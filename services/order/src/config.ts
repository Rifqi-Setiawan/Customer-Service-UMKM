import { loadConfig } from '@toko/platform';
import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  APP_VERSION: z.string().min(1).default('dev'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  NATS_URL: z.url({ protocol: /^nats$/ }),
  CATALOG_URL: z.url({ protocol: /^https?$/ }),
  INTERNAL_TOKEN: z.string().min(16),
});

export type OrderConfig = z.infer<typeof schema>;

export function loadOrderConfig(env: Record<string, string | undefined>): OrderConfig {
  return loadConfig(schema, env);
}
