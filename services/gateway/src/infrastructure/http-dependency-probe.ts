import type { DependencyProbe } from '../application/ports/dependency-probe.js';

/** Adapter HTTP untuk port DependencyProbe. */
export function httpDependencyProbe(name: string, baseUrl: string): DependencyProbe {
  const url = new URL('/health/live', baseUrl);
  return {
    name,
    async check(signal) {
      const response = await fetch(url, { signal });
      await response.body?.cancel();
      if (!response.ok) throw new Error(`${name} answered ${String(response.status)}`);
    },
  };
}
