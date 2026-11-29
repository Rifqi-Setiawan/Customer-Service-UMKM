import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ConfigError, loadConfig } from '../src/index.js';

const schema = z.object({ PORT: z.coerce.number().int(), API_TOKEN: z.string().min(32) });

describe('loadConfig', () => {
  it('returns parsed values', () => {
    const token = 'a'.repeat(32);
    expect(loadConfig(schema, { PORT: '3000', API_TOKEN: token })).toEqual({
      PORT: 3000,
      API_TOKEN: token,
    });
  });

  it('names invalid variables without leaking values', () => {
    const run = () => loadConfig(schema, { PORT: 'abc', API_TOKEN: 's3cret' });
    expect(run).toThrow(ConfigError);
    expect(run).toThrow(/PORT/);
    expect(run).toThrow(/API_TOKEN/);
    expect(run).not.toThrow(/s3cret|abc/);
  });

  it('names missing variables', () => {
    expect(() => loadConfig(schema, {})).toThrow(/PORT.*API_TOKEN/);
  });
});
