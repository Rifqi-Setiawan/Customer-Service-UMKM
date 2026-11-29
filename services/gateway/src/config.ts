import { loadConfig } from '@toko/platform';
import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  APP_VERSION: z.string().min(1).default('dev'),
  CATALOG_URL: z.url({ protocol: /^https?$/ }),
  PROBE_TIMEOUT_MS: z.coerce.number().int().positive().default(1000),
});

export type GatewayConfig = z.infer<typeof schema>;

export function loadGatewayConfig(env: Record<string, string | undefined>): GatewayConfig {
  return loadConfig(schema, env);
}
