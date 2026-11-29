import type { ChatMessage } from '@toko/contracts';
import type { LiveUpdates } from '../application/chat-service.js';

type Listener = (message: ChatMessage) => void;

/**
 * Siaran pesan baru ke koneksi SSE yang terbuka di proses ini. Cukup untuk satu instance;
 * untuk beberapa instance, ganti dengan langganan subjek NATS.
 */
export function createLiveHub(): LiveUpdates & {
  /** '*' mendengar semua percakapan. */
  listen(conversationId: string, listener: Listener): () => void;
} {
  const listeners = new Map<string, Set<Listener>>();
  const add = (key: string, listener: Listener) => {
    const set = listeners.get(key) ?? new Set();
    set.add(listener);
    listeners.set(key, set);
    return () => {
      set.delete(listener);
    };
  };
  return {
    publish(conversationId, message) {
      for (const key of [conversationId, '*']) {
        for (const listener of listeners.get(key) ?? []) listener(message);
      }
    },
    listen: add,
  };
}

export type LiveHub = ReturnType<typeof createLiveHub>;
