import { describe, expect, it } from 'vitest';
import { CircuitOpenError, createCircuitBreaker } from '../src/index.js';

describe('circuit breaker', () => {
  it('opens after repeated failures, then lets one trial through after the cool-down', async () => {
    let now = 0;
    let calls = 0;
    const breaker = createCircuitBreaker({
      failureThreshold: 2,
      coolDownMs: 1000,
      clock: () => now,
    });
    const failing = () => {
      calls += 1;
      return Promise.reject(new Error('down'));
    };
    await expect(breaker.run(failing)).rejects.toThrow('down');
    await expect(breaker.run(failing)).rejects.toThrow('down');
    await expect(breaker.run(failing)).rejects.toBeInstanceOf(CircuitOpenError);
    expect(calls).toBe(2);

    now = 1001;
    await expect(breaker.run(() => Promise.resolve('ok'))).resolves.toBe('ok');
    await expect(breaker.run(failing)).rejects.toThrow('down');
    await expect(breaker.run(() => Promise.resolve('again'))).resolves.toBe('again');
  });
});
