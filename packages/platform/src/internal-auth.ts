import { createHash, timingSafeEqual } from 'node:crypto';
import type { onRequestHookHandler } from 'fastify';
import { AppError } from './app-error.js';

export const INTERNAL_TOKEN_HEADER = 'x-internal-token';

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

/** Hanya service lain di jaringan privat yang boleh memanggil route ini. */
export function requireInternalToken(token: string): onRequestHookHandler {
  const expected = digest(token);
  return (request, _reply, done) => {
    const given = request.headers[INTERNAL_TOKEN_HEADER];
    if (typeof given === 'string' && timingSafeEqual(digest(given), expected)) {
      done();
      return;
    }
    done(new AppError('UNAUTHORIZED', 'Missing or invalid internal token', 401));
  };
}
