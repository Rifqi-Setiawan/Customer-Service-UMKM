import { loadConfig } from '@toko/platform';
import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  APP_VERSION: z.string().min(1).default('dev'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  INTERNAL_TOKEN: z.string().min(16),
  NATS_URL: z.url({ protocol: /^nats$/ }),
  SEED_DEMO: z.enum(['true', 'false']).default('false'),
});

export type CatalogConfig = z.infer<typeof schema>;

export function loadCatalogConfig(env: Record<string, string | undefined>): CatalogConfig {
  return loadConfig(schema, env);
}
