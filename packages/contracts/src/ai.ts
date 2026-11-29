import { z } from 'zod';

export const chatTurnSchema = z.object({
  role: z.enum(['buyer', 'bot', 'seller', 'system']),
  content: z.string().max(4000),
});

export const replyRequestSchema = z.object({
  buyerId: z.string().min(8).max(64),
  /** Riwayat terbaru, pesan terakhir adalah pesan pembeli yang dijawab. */
  history: z.array(chatTurnSchema).min(1).max(40),
  turnId: z.uuid(),
});

/** Baris NDJSON dari ai ke chat. */
export const replyChunkSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('delta'), text: z.string() }),
  z.object({
    type: z.literal('final'),
    text: z.string(),
    handoff: z.boolean(),
    draftOrderId: z.uuid().nullable(),
    degraded: z.boolean(),
  }),
]);

export type ChatTurn = z.infer<typeof chatTurnSchema>;
export type ReplyRequest = z.infer<typeof replyRequestSchema>;
export type ReplyChunk = z.infer<typeof replyChunkSchema>;
