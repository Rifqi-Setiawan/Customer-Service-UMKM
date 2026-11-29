import { availabilitySchema, errorBodySchema, reserveResponseSchema } from '@toko/contracts';
import { INTERNAL_TOKEN_HEADER } from '@toko/platform';
import type { z } from 'zod';
import {
  CatalogRejected,
  CatalogUnavailable,
  type CatalogGateway,
} from '../application/ports/catalog-gateway.js';

const ATTEMPTS = 3;

export function httpCatalogGateway(options: {
  baseUrl: string;
  token: string;
  timeoutMs: number;
}): CatalogGateway {
  async function once<S extends z.ZodType>(
    path: string,
    schema: S,
    body?: unknown,
  ): Promise<z.infer<S>> {
    let response: Response;
    let payload: unknown;
    try {
      response = await fetch(new URL(path, options.baseUrl), {
        signal: AbortSignal.timeout(options.timeoutMs),
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          [INTERNAL_TOKEN_HEADER]: options.token,
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      payload = await response.json();
    } catch (error) {
      throw new CatalogUnavailable('catalog tidak menjawab', { cause: error });
    }
    if (response.status >= 400 && response.status < 500) {
      const parsed = errorBodySchema.safeParse(payload);
      throw new CatalogRejected(
        parsed.data?.error.code ?? 'REJECTED',
        parsed.data?.error.message ?? 'catalog menolak permintaan',
      );
    }
    const parsed = schema.safeParse(payload);
    if (!response.ok || !parsed.success) {
      throw new CatalogUnavailable(`catalog menjawab ${String(response.status)}`);
    }
    return parsed.data;
  }

  /** Hanya untuk operasi idempoten: availability (baca) dan reserve (berkunci orderId). */
  async function withRetry<T>(call: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await call();
      } catch (error) {
        if (!(error instanceof CatalogUnavailable) || attempt >= ATTEMPTS) throw error;
        await new Promise((resolve) => setTimeout(resolve, 50 * attempt));
      }
    }
  }

  return {
    availability: (date) =>
      withRetry(() => once(`/availability?date=${encodeURIComponent(date)}`, availabilitySchema)),
    reserve: async (request) =>
      (await withRetry(() => once('/reservations', reserveResponseSchema, request))).outcome,
  };
}
