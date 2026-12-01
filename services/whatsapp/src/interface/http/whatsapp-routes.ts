import { requireInternalToken } from '@toko/platform';
import type { FastifyInstance } from 'fastify';
import type { TransportStatus } from '../../infrastructure/baileys-transport.js';

export interface Link {
  status(): TransportStatus;
  connect(): Promise<void>;
  logout(): Promise<void>;
}

/** Dipanggil gateway untuk menu WhatsApp di dashboard; gateway yang memastikan hanya pemilik. */
export function registerWhatsAppRoutes(app: FastifyInstance, link: Link, token: string): void {
  void app.register((routes, _options, done) => {
    routes.addHook('onRequest', requireInternalToken(token));
    routes.get('/link', () => link.status());
    routes.post('/link/connect', async () => {
      await link.connect();
      return link.status();
    });
    routes.post('/link/logout', async () => {
      await link.logout();
      return link.status();
    });
    done();
  });
}
