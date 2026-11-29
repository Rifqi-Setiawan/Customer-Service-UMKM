import type { ServerResponse } from 'node:http';
import type { FastifyInstance } from 'fastify';

/**
 * Stream panjang (SSE, NDJSON) yang di-hijack tidak ikut ditutup oleh app.close(), sehingga
 * shutdown menunggu sampai batas waktu. Daftarkan di sini supaya ditutup lebih dulu.
 */
export function trackOpenStreams(app: FastifyInstance): (response: ServerResponse) => void {
  const open = new Set<ServerResponse>();
  app.addHook('preClose', (done) => {
    for (const response of open) response.end();
    done();
  });
  return (response) => {
    open.add(response);
    response.on('close', () => open.delete(response));
  };
}
