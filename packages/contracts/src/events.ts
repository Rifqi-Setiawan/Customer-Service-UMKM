import { z } from 'zod';
import { productSchema } from './catalog.js';

/** Amplop yang sama untuk semua event. id dipakai penerima untuk membuang duplikat. */
export const eventEnvelopeSchema = z.object({
  id: z.uuid(),
  type: z.string().regex(/^[a-z_]+\.[a-z_]+$/),
  occurredAt: z.iso.datetime(),
  data: z.unknown(),
  /** Konteks W3C trace, supaya satu trace menyambung dari pembuat event ke penerimanya. */
  traceparent: z.string().optional(),
});

export const productUpdatedSchema = productSchema;

export const orderEventSchema = z.object({
  orderId: z.uuid(),
  code: z.string(),
  buyerId: z.string(),
  status: z.string(),
  /** Hanya bermakna pada order.cancelled: true bila produksi belum mulai. */
  releaseStock: z.boolean(),
});

export type EventEnvelope = z.infer<typeof eventEnvelopeSchema>;
export type OrderEvent = z.infer<typeof orderEventSchema>;
