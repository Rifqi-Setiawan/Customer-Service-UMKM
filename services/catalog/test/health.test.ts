import { healthReportSchema } from '@toko/contracts';
import { createLogger } from '@toko/platform';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { CatalogService } from '../src/application/catalog-service.js';
import { loadCatalogConfig } from '../src/config.js';

const required = {
  DATABASE_URL: 'postgres://user:pass@localhost:5432/catalog',
  INTERNAL_TOKEN: 'internal-token-for-tests',
  NATS_URL: 'nats://localhost:4222',
};

function app() {
  return buildApp({
    config: loadCatalogConfig({ ...required, APP_VERSION: 'abc123' }),
    logger: createLogger({ service: 'catalog', level: 'silent' }),
    catalog: {} as CatalogService,
    probes: [{ name: 'database', check: () => Promise.resolve() }],
  });
}

describe('catalog health', () => {
  it('is alive', async () => {
    const res = await app().inject('/health/live');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
  });

  it('reports readiness with its version', async () => {
    const res = await app().inject('/health/ready');
    expect(res.statusCode).toBe(200);
    expect(healthReportSchema.parse(res.json())).toEqual({
      status: 'ok',
      service: 'catalog',
      version: 'abc123',
      checks: { database: 'up' },
    });
  });

  it('has safe defaults but no default secrets', () => {
    expect(loadCatalogConfig(required)).toMatchObject({
      PORT: 3000,
      LOG_LEVEL: 'info',
      SEED_DEMO: 'false',
    });
    expect(() => loadCatalogConfig({})).toThrow(/DATABASE_URL.*INTERNAL_TOKEN.*NATS_URL/);
  });
});
