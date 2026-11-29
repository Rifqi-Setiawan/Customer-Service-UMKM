import { createLogger } from '@toko/platform';
import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthService } from '../src/application/auth-service.js';
import { loadGatewayConfig } from '../src/config.js';

const app = buildApp({
  config: loadGatewayConfig({
    DATABASE_URL: 'postgres://u:p@localhost:5432/gateway',
    CATALOG_URL: 'http://127.0.0.1:1',
    ORDER_URL: 'http://127.0.0.1:1',
    CHAT_URL: 'http://127.0.0.1:1',
    INTERNAL_TOKEN: 'internal-token-for-tests',
    SESSION_SECRET: 's'.repeat(32),
  }),
  logger: createLogger({ service: 'gateway', level: 'silent' }),
  auth: { login: () => Promise.resolve(null) } as unknown as AuthService,
  probes: [],
});
afterAll(() => app.close());

const login = (visitor: string) =>
  app.inject({
    method: 'POST',
    url: '/api/seller/login',
    remoteAddress: '172.18.0.1',
    headers: {
      'x-forwarded-for': visitor,
      'x-requested-with': 'toko-kue',
      'content-type': 'application/json',
    },
    payload: { username: 'x', password: 'y' },
  });

describe('rate limit behind the reverse proxy', () => {
  it('counts each visitor separately', async () => {
    for (let i = 0; i < 12; i += 1) await login('203.0.113.1');
    expect((await login('203.0.113.1')).statusCode).toBe(429);
    expect((await login('198.51.100.7')).statusCode).toBe(401);
  });
});
