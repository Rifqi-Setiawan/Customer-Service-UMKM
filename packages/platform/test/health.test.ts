import { describe, expect, it } from 'vitest';
import { buildHealthReport, type Probe } from '../src/index.js';

const base = { service: 't', version: '1', timeoutMs: 50 };

describe('buildHealthReport', () => {
  it('is ok when every probe passes', async () => {
    const probes: Probe[] = [{ name: 'db', check: () => Promise.resolve() }];
    await expect(buildHealthReport({ ...base, probes })).resolves.toEqual({
      status: 'ok',
      service: 't',
      version: '1',
      checks: { db: 'up' },
    });
  });

  it('is degraded when a probe throws', async () => {
    const probes: Probe[] = [{ name: 'db', check: () => Promise.reject(new Error('x')) }];
    const report = await buildHealthReport({ ...base, probes });
    expect(report.status).toBe('degraded');
    expect(report.checks).toEqual({ db: 'down' });
  });

  it('gives up on a probe that never settles, even if it ignores the signal', async () => {
    const probes: Probe[] = [{ name: 'db', check: () => new Promise(() => undefined) }];
    const started = Date.now();
    const report = await buildHealthReport({ ...base, probes });
    expect(report.checks).toEqual({ db: 'down' });
    expect(Date.now() - started).toBeLessThan(500);
  });
});
