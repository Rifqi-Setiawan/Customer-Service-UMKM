import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  connectBus,
  createLogger,
  newEvent,
  OUTBOX_SQL,
  relayOutbox,
  writeOutbox,
  type EventBus,
} from '../src/index.js';
import { createTestDatabase, type TestDatabase } from '../src/testing.js';

const url = process.env['TEST_NATS_URL'] ?? 'nats://127.0.0.1:54222';
const logger = createLogger({ service: 't', level: 'silent' });
const run = randomUUID().slice(0, 8);

async function until(check: () => boolean, ms = 5000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error('condition not met in time');
    await sleep(25);
  }
}

let bus: EventBus;
let db: TestDatabase;

beforeAll(async () => {
  // Stream sendiri per run supaya tes tidak saling membaca pesan.
  bus = await connectBus({ url, logger, stream: `T${run}`, retryDelayMs: 50, maxDeliveries: 3 });
  db = await createTestDatabase();
  await db.pool.query(OUTBOX_SQL);
});
afterAll(async () => {
  await bus.destroyStreams();
  await bus.close();
  await db.drop();
});

describe('event bus', () => {
  it('delivers once even if the same event is published twice', async () => {
    const seen: string[] = [];
    await bus.subscribe('once', ['thing.happened'], (event) => {
      seen.push(event.id);
      return Promise.resolve();
    });
    const event = newEvent('thing.happened', { n: 1 });
    await bus.publish(event);
    await bus.publish(event);
    await until(() => seen.length > 0);
    await sleep(200);
    expect(seen).toEqual([event.id]);
  });

  it('retries a failing handler', async () => {
    let attempts = 0;
    await bus.subscribe('retry', ['thing.flaky'], () => {
      attempts += 1;
      return attempts < 2 ? Promise.reject(new Error('x')) : Promise.resolve();
    });
    await bus.publish(newEvent('thing.flaky', {}));
    await until(() => attempts === 2);
  });

  it('moves a poison message to the dead letter stream', async () => {
    let attempts = 0;
    await bus.subscribe('poison', ['thing.broken'], () => {
      attempts += 1;
      return Promise.reject(new Error('always'));
    });
    await bus.publish(newEvent('thing.broken', {}));
    await until(() => attempts === 3);
    await sleep(200);
    expect(attempts).toBe(3);
    await expect(bus.deadLetters('poison')).resolves.toBe(1);
  });
});

describe('outbox', () => {
  it('publishes committed events once and keeps them when publishing fails', async () => {
    const event = newEvent('thing.saved', { n: 2 });
    await writeOutbox(db.pool, [event]);
    const failing = () => Promise.reject(new Error('broker down'));
    await expect(relayOutbox(db.pool, failing)).rejects.toThrow('broker down');

    const published: string[] = [];
    const publish = (e: { id: string }) => {
      published.push(e.id);
      return Promise.resolve();
    };
    await expect(relayOutbox(db.pool, publish)).resolves.toBe(1);
    await expect(relayOutbox(db.pool, publish)).resolves.toBe(0);
    expect(published).toEqual([event.id]);
  });
});
