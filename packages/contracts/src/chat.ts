import { z } from 'zod';

export const chatMessageSchema = z.object({
  id: z.uuid(),
  conversationId: z.uuid(),
  role: z.enum(['buyer', 'bot', 'seller', 'system']),
  content: z.string(),
  draftOrderId: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
});

export const conversationSchema = z.object({
  id: z.uuid(),
  buyerId: z.string(),
  mode: z.enum(['bot', 'human']),
  updatedAt: z.iso.datetime(),
});

export const sendMessageSchema = z.object({ text: z.string().trim().min(1).max(1000) });
export const setModeSchema = z.object({ mode: z.enum(['bot', 'human']) });

/** Baris NDJSON saat pembeli mengirim pesan. */
export const sendChunkSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('message'), message: chatMessageSchema }),
  z.object({ type: z.literal('delta'), text: z.string() }),
  z.object({ type: z.literal('error'), message: z.string() }),
  z.object({ type: z.literal('done') }),
]);
export type ChatMessage = z.infer<typeof chatMessageSchema>;
export type Conversation = z.infer<typeof conversationSchema>;
export type SendChunk = z.infer<typeof sendChunkSchema>;

/**
 * Terbit untuk setiap pesan yang tersimpan, supaya kanal lain (misalnya WhatsApp) bisa
 * meneruskannya ke pembeli. Penerima memilih sendiri pesan mana yang relevan.
 */
export const CHAT_MESSAGE_POSTED = 'chat.message_posted';
export const chatMessagePostedSchema = z.object({
  buyerId: z.string(),
  message: chatMessageSchema,
});
export type ChatMessagePosted = z.infer<typeof chatMessagePostedSchema>;
