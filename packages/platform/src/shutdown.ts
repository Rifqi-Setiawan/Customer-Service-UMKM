import type { Logger } from './logger.js';

/**
 * Menutup sumber daya berurutan (mis. HTTP server dulu, baru database), dengan batas waktu
 * supaya proses tidak menggantung saat container diminta berhenti.
 */
export function createShutdown(options: {
  closers: (() => Promise<unknown>)[];
  timeoutMs: number;
  logger: Logger;
  exit: (code: number) => void;
}): (signal: string) => Promise<void> {
  let running: Promise<void> | undefined;

  async function run(signal: string): Promise<void> {
    options.logger.info({ signal }, 'shutting down');
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error('shutdown timed out'));
      }, options.timeoutMs);
    });
    const closeAll = async (): Promise<void> => {
      for (const close of options.closers) await close();
    };
    try {
      await Promise.race([closeAll(), deadline]);
      options.exit(0);
    } catch (error) {
      options.logger.error({ err: error }, 'shutdown failed');
      options.exit(1);
    } finally {
      clearTimeout(timer);
    }
  }

  return (signal) => (running ??= run(signal));
}
