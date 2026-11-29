import { loadConfig } from '@toko/platform';
import { z } from 'zod';

const optional = z.string().trim().min(1).optional().catch(undefined);

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  APP_VERSION: z.string().min(1).default('dev'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  NATS_URL: z.url({ protocol: /^nats$/ }),
  CATALOG_URL: z.url({ protocol: /^https?$/ }),
  ORDER_URL: z.url({ protocol: /^https?$/ }),
  INTERNAL_TOKEN: z.string().min(16),
  /** Tanpa tiga nilai ini asisten tetap jalan dalam mode terbatas: semua chat diteruskan ke penjual. */
  LLM_BASE_URL: optional,
  LLM_API_KEY: optional,
  LLM_MODEL: optional,
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
  LLM_DAILY_TOKEN_LIMIT: z.coerce.number().int().positive().default(300_000),
});

export type AiConfig = z.infer<typeof schema>;

export function loadAiConfig(env: Record<string, string | undefined>): AiConfig {
  return loadConfig(schema, env);
}
