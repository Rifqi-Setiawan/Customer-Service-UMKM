export type OrderErrorCode =
  | 'INVALID_TRANSITION'
  | 'EXPIRED'
  | 'ORDER_NOT_FOUND'
  | 'PRICE_CHANGED'
  | 'NOT_AVAILABLE'
  | 'CONFLICT';

export class OrderError extends Error {
  override readonly name = 'OrderError';

  constructor(
    readonly code: OrderErrorCode,
    message: string,
  ) {
    super(`${code}: ${message}`);
  }
}
