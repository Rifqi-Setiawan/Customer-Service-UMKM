import type { Availability, ReserveRequest, ReserveResponse } from '@toko/contracts';
import {
  CatalogUnavailable,
  type CatalogGateway,
} from '../src/application/ports/catalog-gateway.js';

/** Pengganti catalog yang bisa dibuat gagal. Reservasinya idempoten seperti aslinya. */
export class FakeCatalog implements CatalogGateway {
  price = 70_000;
  available = 10;
  outcome: ReserveResponse['outcome'] = 'reserved';
  mode: 'ok' | 'down' | 'lose-response' = 'ok';
  reserveCalls = 0;
  reservations = new Map<string, ReserveRequest>();

  availability(date: string): Promise<Availability> {
    return Promise.resolve({
      date,
      items: [
        {
          productId: 'brownies',
          name: 'Brownies',
          kind: 'preorder',
          priceRupiah: this.price,
          available: this.available,
          reason: null,
          availableToday: null,
        },
      ],
    });
  }

  /** Pesanan yang membuat catalog melempar error tak terduga. */
  explodeFor = new Set<string>();

  reserve(request: ReserveRequest): Promise<ReserveResponse['outcome']> {
    this.reserveCalls += 1;
    if (this.explodeFor.has(request.orderId)) return Promise.reject(new Error('unexpected'));
    if (this.mode === 'down') return Promise.reject(new CatalogUnavailable('down'));
    if (this.outcome === 'reserved') this.reservations.set(request.orderId, request);
    if (this.mode === 'lose-response') return Promise.reject(new CatalogUnavailable('timeout'));
    return Promise.resolve(this.outcome);
  }
}
