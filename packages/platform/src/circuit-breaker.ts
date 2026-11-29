export class CircuitOpenError extends Error {
  override readonly name = 'CircuitOpenError';
}

/**
 * Berhenti memanggil dependensi yang terus gagal, supaya request tidak menumpuk menunggu timeout.
 * Setelah jeda, satu percobaan dibiarkan lewat untuk menguji apakah sudah pulih.
 */
export function createCircuitBreaker(options: {
  failureThreshold: number;
  coolDownMs: number;
  clock?: () => number;
}) {
  const clock = options.clock ?? Date.now;
  let failures = 0;
  let openedAt: number | undefined;

  return {
    async run<T>(call: () => Promise<T>): Promise<T> {
      if (openedAt !== undefined && clock() - openedAt < options.coolDownMs) {
        throw new CircuitOpenError('dependency is failing; not calling it for now');
      }
      try {
        const result = await call();
        failures = 0;
        openedAt = undefined;
        return result;
      } catch (error) {
        failures += 1;
        if (failures >= options.failureThreshold || openedAt !== undefined) openedAt = clock();
        throw error;
      }
    },
  };
}
