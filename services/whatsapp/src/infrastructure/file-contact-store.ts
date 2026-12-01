import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import type { ContactStore } from '../application/ports.js';

const schema = z.object({
  contacts: z.record(z.string(), z.string()),
  delivered: z.array(z.string()),
});
type State = z.infer<typeof schema>;

/** Cukup untuk membuang event ganda dari redelivery, tanpa membuat berkas tumbuh terus. */
const DELIVERED_KEPT = 2000;

/**
 * Disimpan di volume yang sama dengan sesi WhatsApp: datanya kecil, hanya dipakai satu proses,
 * dan tidak perlu database sendiri. Ditulis lewat rename supaya tidak pernah setengah jadi.
 */
export function fileContactStore(path: string): ContactStore {
  const state: State = existsSync(path)
    ? schema.parse(JSON.parse(readFileSync(path, 'utf8')))
    : { contacts: {}, delivered: [] };
  const seen = new Set(state.delivered);

  const save = () => {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    const temp = `${path}.${randomUUID()}.tmp`;
    writeFileSync(temp, JSON.stringify(state), { mode: 0o600 });
    renameSync(temp, path);
  };

  return {
    buyerFor: (chatId) => Promise.resolve(state.contacts[chatId]),
    register(chatId, buyerId) {
      state.contacts[chatId] = buyerId;
      save();
      return Promise.resolve();
    },
    chatFor(buyerId) {
      const found = Object.entries(state.contacts).find(([, id]) => id === buyerId);
      return Promise.resolve(found?.[0]);
    },
    delivered: (eventId) => Promise.resolve(seen.has(eventId)),
    markDelivered(eventId) {
      seen.add(eventId);
      state.delivered.push(eventId);
      if (state.delivered.length > DELIVERED_KEPT) {
        for (const old of state.delivered.splice(0, state.delivered.length - DELIVERED_KEPT)) {
          seen.delete(old);
        }
      }
      save();
      return Promise.resolve();
    },
  };
}
