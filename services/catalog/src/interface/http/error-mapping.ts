import { AppError } from '@toko/platform';
import { DomainError, type DomainErrorCode } from '../../domain/errors.js';

const STATUS: Record<DomainErrorCode, number> = {
  INVALID_DATE: 422,
  PAST_DATE: 422,
  LEAD_TIME: 422,
  READY_ONLY_TODAY: 422,
  MIXED_KINDS: 422,
  INVALID_QUANTITY: 422,
  PRODUCT_INACTIVE: 422,
  WRONG_KIND: 422,
  PRODUCT_NOT_FOUND: 404,
  RESERVATION_NOT_FOUND: 404,
  PRODUCT_EXISTS: 409,
  BELOW_RESERVED: 409,
  RESERVATION_CONFLICT: 409,
};

export function mapDomainError(error: unknown): AppError | undefined {
  return error instanceof DomainError
    ? new AppError(error.code, error.message, STATUS[error.code])
    : undefined;
}
