import { AppError } from '@toko/platform';
import { ChatError } from '../../domain/errors.js';

export function mapChatError(error: unknown): AppError | undefined {
  if (!(error instanceof ChatError)) return undefined;
  return new AppError(error.code, error.message, error.code === 'RATE_LIMITED' ? 429 : 404);
}
