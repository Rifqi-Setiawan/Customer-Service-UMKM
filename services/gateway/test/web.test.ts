import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLogger } from '@toko/platform';
import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthService } from '../src/application/auth-service.js';
import { loadGatewayConfig } from '../src/config.js';

const root = mkdtempSync(join(tmpdir(), 'web-'));
writeFileSync(join(root, 'index.html'), '<!doctype html><title>Dapur Manis</title>');
writeFileSync(join(root, 'app.js'), 'console.log(1)');

const app = buildApp({
  config: loadGatewayConfig({
    DATABASE_URL: 'postgres://u:p@localhost:5432/gateway',
    CATALOG_URL: 'http://catalog:3000',
    ORDER_URL: 'http://order:3000',
    CHAT_URL: 'http://chat:3000',
    INTERNAL_TOKEN: 'internal-token-for-tests',
    SESSION_SECRET: 's'.repeat(32),
    WEB_ROOT: root,
  }),
  logger: createLogger({ service: 'gateway', level: 'silent' }),
  auth: {} as AuthService,
  probes: [],
});
afterAll(() => app.close());

describe('web app', () => {
  it('serves files and falls back to index.html for app routes', async () => {
    expect((await app.inject('/app.js')).payload).toBe('console.log(1)');
    const page = await app.inject('/penjual');
    expect(page.statusCode).toBe(200);
    expect(page.payload).toContain('Dapur Manis');
    expect(page.headers['content-security-policy']).toContain("default-src 'self'");
  });

  it('gives the browser its buyer id with the page, before any API call', async () => {
    const page = await app.inject('/');
    expect(page.cookies.map((c) => c.name)).toContain('buyer');
  });

  it('keeps JSON 404s for unknown API routes', async () => {
    const res = await app.inject('/api/tidak-ada');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });
});
