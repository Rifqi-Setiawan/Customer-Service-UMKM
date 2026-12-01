import { z } from 'zod';

export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const productIdSchema = z.string().regex(/^[a-z0-9-]{1,60}$/);

export const orderLineSchema = z.object({
  productId: productIdSchema,
  quantity: z.number().int().min(1).max(100),
});

export const productSchema = z.object({
  id: productIdSchema,
  name: z.string().min(1).max(100),
  description: z.string().max(2000),
  priceRupiah: z.number().int().positive(),
  kind: z.enum(['ready', 'preorder']),
  leadDays: z.number().int().min(0).max(30),
  dailyCapacity: z.number().int().min(0).max(10_000),
  active: z.boolean(),
});

export const availabilitySchema = z.object({
  date: isoDateSchema,
  items: z.array(
    z.object({
      productId: productIdSchema,
      name: z.string(),
      kind: z.enum(['ready', 'preorder']),
      priceRupiah: z.number().int(),
      available: z.number().int().min(0),
      reason: z.enum(['ONLY_TODAY', 'LEAD_TIME', 'SOLD_OUT']).nullable(),
      /** Produk siap: sisa stok hari ini, apa pun tanggal yang ditanya. Pre-order: null. */
      availableToday: z.number().int().min(0).nullable(),
    }),
  ),
});

export const reserveRequestSchema = z.object({
  orderId: z.uuid(),
  pickupDate: isoDateSchema,
  items: z.array(orderLineSchema).min(1).max(20),
});

/** insufficient: stok/slot kurang. released: order ini sudah dilepas, tidak boleh direservasi lagi. */
export const reserveResponseSchema = z.object({
  outcome: z.enum(['reserved', 'insufficient', 'released']),
});

export type ProductDto = z.infer<typeof productSchema>;
export type OrderLineDto = z.infer<typeof orderLineSchema>;
export type Availability = z.infer<typeof availabilitySchema>;
export type ReserveRequest = z.infer<typeof reserveRequestSchema>;
export type ReserveResponse = z.infer<typeof reserveResponseSchema>;
