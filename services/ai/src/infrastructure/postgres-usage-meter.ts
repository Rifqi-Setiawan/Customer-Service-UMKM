import type { Pool } from '@toko/platform';
import type { UsageMeter } from '../application/ports/knowledge.js';

const jakartaDay = (now: Date): string =>
  new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

export function postgresUsageMeter(pool: Pool, clock: () => Date): UsageMeter {
  return {
    async usedToday() {
      const result = await pool.query<{ tokens: number }>(
        'SELECT tokens FROM usage_daily WHERE day = $1',
        [jakartaDay(clock())],
      );
      return result.rows[0]?.tokens ?? 0;
    },
    async record(tokens) {
      await pool.query(
        `INSERT INTO usage_daily (day, tokens, requests) VALUES ($1, $2, 1)
         ON CONFLICT (day) DO UPDATE SET tokens = usage_daily.tokens + $2,
           requests = usage_daily.requests + 1`,
        [jakartaDay(clock()), tokens],
      );
    },
  };
}
