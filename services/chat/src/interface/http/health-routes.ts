import type { HealthReport } from '@toko/contracts';
import type { FastifyInstance } from 'fastify';

/** live: proses hidup. ready: siap melayani, termasuk dependensinya. */
export function registerHealthRoutes(
  app: FastifyInstance,
  readiness: () => Promise<HealthReport>,
): void {
  app.get('/health/live', () => ({ status: 'ok' }));

  app.get('/health/ready', async (_request, reply) => {
    const report = await readiness();
    return reply.status(report.status === 'ok' ? 200 : 503).send(report);
  });
}
