import type { HealthReport } from '@toko/contracts';

export interface Probe {
  name: string;
  check(signal: AbortSignal): Promise<void>;
}

/** Batas waktu ditegakkan di sini juga, jadi probe yang mengabaikan signal tetap dianggap down. */
async function runProbe(probe: Probe, timeoutMs: number): Promise<'up' | 'down'> {
  const signal = AbortSignal.timeout(timeoutMs);
  const expired = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => {
      reject(new Error(`probe ${probe.name} timed out`));
    });
  });
  try {
    await Promise.race([probe.check(signal), expired]);
    return 'up';
  } catch {
    return 'down';
  }
}

export async function buildHealthReport(options: {
  service: string;
  version: string;
  probes: Probe[];
  timeoutMs: number;
}): Promise<HealthReport> {
  const results = await Promise.all(
    options.probes.map(
      async (probe) => [probe.name, await runProbe(probe, options.timeoutMs)] as const,
    ),
  );
  return {
    status: results.every(([, state]) => state === 'up') ? 'ok' : 'degraded',
    service: options.service,
    version: options.version,
    checks: Object.fromEntries(results),
  };
}
