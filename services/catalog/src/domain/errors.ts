export type DomainErrorCode =
  | 'INVALID_DATE'
  | 'PAST_DATE'
  | 'LEAD_TIME'
  | 'READY_ONLY_TODAY'
  | 'MIXED_KINDS'
  | 'INVALID_QUANTITY'
  | 'PRODUCT_NOT_FOUND'
  | 'PRODUCT_INACTIVE'
  | 'PRODUCT_EXISTS'
  | 'WRONG_KIND'
  | 'BELOW_RESERVED'
  | 'RESERVATION_CONFLICT'
  | 'RESERVATION_NOT_FOUND';

export class DomainError extends Error {
  override readonly name = 'DomainError';

  constructor(
    readonly code: DomainErrorCode,
    message: string,
  ) {
    super(message);
  }
}
