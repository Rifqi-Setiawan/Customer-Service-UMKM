import { describe, expect, it } from 'vitest';
import { createLogger } from '../src/index.js';

function capture() {
  const lines: string[] = [];
  const log = createLogger({
    service: 't',
    level: 'info',
    destination: { write: (line) => void lines.push(line) },
  });
  return { log, output: () => lines.join('') };
}

describe('createLogger', () => {
  it('tags every line with the service name', () => {
    const { log, output } = capture();
    log.info('hello');
    expect(output()).toContain('"service":"t"');
  });

  it('redacts secrets in logs', () => {
    const { log, output } = capture();
    log.info({
      req: { headers: { authorization: 'Bearer x1', cookie: 'sid=x2' } },
      password: 'x3',
      token: 'x4',
      user: { password: 'x5', token: 'x6' },
    });
    expect(output()).not.toMatch(/x1|x2|x3|x4|x5|x6/);
  });
});
