import { loadConfig } from '@toko/platform';
import { z } from 'zod';

const httpUrl = z.url({ protocol: /^https?$/ });

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  APP_VERSION: z.string().min(1).default('dev'),
  NATS_URL: z.url({ protocol: /^nats$/ }),
  CHAT_URL: httpUrl,
  ORDER_URL: httpUrl,
  INTERNAL_TOKEN: z.string().min(16),
  /** Volume tempat sesi WhatsApp dan peta kontak disimpan. */
  STATE_DIR: z.string().min(1).default('/data'),
});

export type WhatsAppConfig = z.infer<typeof schema>;

export function loadWhatsAppConfig(env: Record<string, string | undefined>): WhatsAppConfig {
  return loadConfig(schema, env);
}
