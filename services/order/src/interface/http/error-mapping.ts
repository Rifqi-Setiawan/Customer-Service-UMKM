import { AppError } from '@toko/platform';
import { CatalogUnavailable } from '../../application/ports/catalog-gateway.js';
import { OrderError, type OrderErrorCode } from '../../domain/errors.js';

const STATUS: Record<OrderErrorCode, number> = {
  ORDER_NOT_FOUND: 404,
  INVALID_TRANSITION: 409,
  CONFLICT: 409,
  PRICE_CHANGED: 409,
  EXPIRED: 410,
  NOT_AVAILABLE: 422,
};

export function mapOrderError(error: unknown): AppError | undefined {
  if (error instanceof OrderError) {
    // Pesan domain diawali kodenya; klien sudah mendapat kode terpisah.
    const message = error.message.slice(error.code.length + 2);
    return new AppError(error.code, message, STATUS[error.code]);
  }
  if (error instanceof CatalogUnavailable) {
    return new AppError('CATALOG_UNAVAILABLE', 'Stok sedang tidak bisa dicek, coba lagi', 503);
  }
  return undefined;
}
