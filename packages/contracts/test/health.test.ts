import { describe, expect, it } from 'vitest';
import { errorBodySchema, healthReportSchema } from '../src/index.js';

describe('healthReportSchema', () => {
  it('accepts a valid report', () => {
    const report = { status: 'ok', service: 'a', version: '1', checks: { db: 'up' } };
    expect(healthReportSchema.parse(report)).toEqual(report);
  });

  it('rejects an unknown health status', () => {
    const report = { status: 'fine', service: 'a', version: '1', checks: {} };
    expect(healthReportSchema.safeParse(report).success).toBe(false);
  });
});

describe('errorBodySchema', () => {
  it('requires a request id', () => {
    expect(errorBodySchema.safeParse({ error: { code: 'X', message: 'y' } }).success).toBe(false);
  });
});
