import { z } from 'zod';
import { isoDateSchema, orderLineSchema } from './catalog.js';

export const orderStatusSchema = z.enum([
  'draft',
  'reserving',
  'awaiting_payment',
  'confirmed',
  'in_production',
  'ready',
  'completed',
  'rejected',
  'expired',
  'cancelled',
]);

export const createDraftRequestSchema = z.object({
  pickupDate: isoDateSchema,
  items: z.array(orderLineSchema).min(1).max(20),
});

export const confirmOrderSchema = z.object({ buyerName: z.string().trim().min(1).max(40) });

export const sellerActionSchema = z.object({
  action: z.enum(['start_production', 'mark_ready', 'complete', 'cancel_by_seller']),
});

export const orderSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  buyerId: z.string(),
  buyerName: z.string().nullable(),
  status: orderStatusSchema,
  kind: z.enum(['ready', 'preorder']),
  pickupDate: isoDateSchema,
  items: z.array(
    z.object({
      productId: z.string(),
      name: z.string(),
      unitPrice: z.number().int(),
      quantity: z.number().int(),
    }),
  ),
  total: z.number().int(),
  amountDue: z.number().int(),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
});

export type OrderDto = z.infer<typeof orderSchema>;
export type CreateDraftRequest = z.infer<typeof createDraftRequestSchema>;
