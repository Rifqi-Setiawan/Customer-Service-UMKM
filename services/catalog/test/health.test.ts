import { healthReportSchema } from '@toko/contracts';
import { createLogger } from '@toko/platform';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadCatalogConfig } from '../src/config.js';

function app() {
  const config = loadCatalogConfig({ APP_VERSION: 'abc123' });
  return buildApp({ config, logger: createLogger({ service: 'catalog', level: 'silent' }) });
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
      checks: {},
    });
  });

  it('has safe defaults', () => {
    expect(loadCatalogConfig({})).toEqual({ PORT: 3000, LOG_LEVEL: 'info', APP_VERSION: 'dev' });
  });
});
