import { loadConfig } from '@toko/platform';
import { z } from 'zod';

const httpUrl = z.url({ protocol: /^https?$/ });

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  APP_VERSION: z.string().min(1).default('dev'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  CATALOG_URL: httpUrl,
  ORDER_URL: httpUrl,
  CHAT_URL: httpUrl,
  /** Kosong = kanal WhatsApp tidak dipasang; menu WhatsApp di dashboard memberi tahu hal itu. */
  WHATSAPP_URL: httpUrl.optional().catch(undefined),
  INTERNAL_TOKEN: z.string().min(16),
  /** Menandatangani cookie pembeli supaya id-nya tidak bisa dipalsukan. */
  SESSION_SECRET: z.string().min(32),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  OWNER_USERNAME: z.string().min(3).optional().catch(undefined),
  OWNER_PASSWORD: z.string().optional().catch(undefined),
  /** Folder hasil build web; kosong = gateway hanya melayani API. */
  WEB_ROOT: z.string().optional().catch(undefined),
  PROBE_TIMEOUT_MS: z.coerce.number().int().positive().default(1000),
  /** Batas request /api per IP per menit. */
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(120),
});

export type GatewayConfig = z.infer<typeof schema>;

export function loadGatewayConfig(env: Record<string, string | undefined>): GatewayConfig {
  return loadConfig(schema, env);
}
