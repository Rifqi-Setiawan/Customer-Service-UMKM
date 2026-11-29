import type { EventEnvelope } from '@toko/contracts';
import type pg from 'pg';
import type { Pool } from './database.js';
import type { Logger } from './logger.js';

/** Disalin ke migrasi tiap service yang menerbitkan event. */
export const OUTBOX_SQL = `
CREATE TABLE outbox (
  seq          bigserial PRIMARY KEY,
  envelope     jsonb NOT NULL,
  published_at timestamptz
);
CREATE INDEX outbox_pending ON outbox (seq) WHERE published_at IS NULL;
`;

/**
 * Ditulis dalam transaksi yang sama dengan perubahan datanya (berikan client transaksinya),
 * sehingga perubahan dan event selalu ada bersama atau tidak sama sekali.
 */
export async function writeOutbox(
  db: Pool | pg.PoolClient,
  events: readonly EventEnvelope[],
): Promise<void> {
  for (const event of events) {
    await db.query('INSERT INTO outbox (envelope) VALUES ($1)', [JSON.stringify(event)]);
  }
}

/** Minimal sekali terkirim: bisa ganda bila mati sebelum commit, jadi penerima harus idempoten. */
export async function relayOutbox(
  pool: Pool,
  publish: (event: EventEnvelope) => Promise<void>,
): Promise<number> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const pending = await client.query<{ seq: string; envelope: EventEnvelope }>(
      `SELECT seq, envelope FROM outbox WHERE published_at IS NULL
       ORDER BY seq LIMIT 50 FOR UPDATE SKIP LOCKED`,
    );
    for (const row of pending.rows) {
      await publish(row.envelope);
      await client.query('UPDATE outbox SET published_at = now() WHERE seq = $1', [row.seq]);
    }
    await client.query('COMMIT');
    return pending.rows.length;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** Menjalankan pekerjaan berulang tanpa tumpang tindih; kegagalan dicatat lalu dicoba lagi. */
export function startPoller(options: {
  name: string;
  intervalMs: number;
  logger: Logger;
  work: () => Promise<unknown>;
}): { stop(): Promise<void> } {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> = Promise.resolve();

  const tick = async (): Promise<void> => {
    try {
      await options.work();
    } catch (error) {
      options.logger.warn({ err: error, job: options.name }, 'job failed');
    }
    if (!stopped) schedule();
  };
  const schedule = (): void => {
    timer = setTimeout(() => {
      running = tick();
    }, options.intervalMs);
  };
  schedule();

  return {
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
    },
  };
}
