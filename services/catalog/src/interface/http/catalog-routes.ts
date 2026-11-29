import {
  isoDateSchema,
  productIdSchema,
  productSchema,
  reserveRequestSchema,
} from '@toko/contracts';
import { requireInternalToken } from '@toko/platform';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { CatalogService } from '../../application/catalog-service.js';

const productParams = z.object({ id: productIdSchema });
const capacityParams = z.object({ id: productIdSchema, date: isoDateSchema });
const orderParams = z.object({ orderId: z.uuid() });

export function registerCatalogRoutes(
  app: FastifyInstance,
  catalog: CatalogService,
  internalToken: string,
): void {
  // Scope tersendiri: hook token tidak ikut mengunci health check.
  void app.register((routes, _options, done) => {
    routes.addHook('onRequest', requireInternalToken(internalToken));

    routes.get('/products', () => catalog.listProducts());
    routes.get('/products/:id', (request) =>
      catalog.getProduct(productParams.parse(request.params).id),
    );
    routes.get('/availability', (request) =>
      catalog.availability(z.object({ date: isoDateSchema }).parse(request.query).date),
    );

    routes.post('/reservations', async (request) => ({
      outcome: await catalog.reserve(reserveRequestSchema.parse(request.body)),
    }));
    routes.post('/reservations/:orderId/release', async (request, reply) => {
      await catalog.release(orderParams.parse(request.params).orderId);
      return reply.status(204).send();
    });
    routes.post('/reservations/:orderId/commit', async (request, reply) => {
      await catalog.commit(orderParams.parse(request.params).orderId);
      return reply.status(204).send();
    });

    routes.post('/products', async (request, reply) => {
      await catalog.createProduct(productSchema.parse(request.body));
      return reply.status(201).send();
    });
    routes.put('/products/:id', async (request, reply) => {
      const { id } = productParams.parse(request.params);
      await catalog.updateProduct({ ...productSchema.parse(request.body), id });
      return reply.status(204).send();
    });
    routes.put('/products/:id/stock', async (request, reply) => {
      const { id } = productParams.parse(request.params);
      const { onHand } = z.object({ onHand: z.number().int().min(0) }).parse(request.body);
      await catalog.setStock(id, onHand);
      return reply.status(204).send();
    });
    routes.put('/products/:id/capacity/:date', async (request, reply) => {
      const { id, date } = capacityParams.parse(request.params);
      const { capacity } = z.object({ capacity: z.number().int().min(0) }).parse(request.body);
      await catalog.setCapacity(id, date, capacity);
      return reply.status(204).send();
    });
    done();
  });
}
