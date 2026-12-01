import type { EventEnvelope } from '@toko/contracts';

export interface StoredMessage {
  id: string;
  conversationId: string;
  role: 'buyer' | 'bot' | 'seller' | 'system';
  content: string;
  draftOrderId: string | null;
  createdAt: Date;
}

export interface StoredConversation {
  id: string;
  buyerId: string;
  mode: 'bot' | 'human';
  updatedAt: Date;
}

export interface ChatRepository {
  findOrCreate(buyerId: string, now: Date): Promise<StoredConversation>;
  find(conversationId: string): Promise<StoredConversation | undefined>;
  findByBuyer(buyerId: string): Promise<StoredConversation | undefined>;
  messages(conversationId: string, limit: number): Promise<StoredMessage[]>;
  countBuyerMessagesSince(conversationId: string, since: Date): Promise<number>;
  /** Menyimpan pesan dan, bila ada, event-nya ke outbox dalam satu transaksi. */
  addMessage(message: StoredMessage, event?: EventEnvelope): Promise<void>;
  /** Mengubah mode dan, bila ada, menulis event ke outbox dalam satu transaksi. */
  setMode(
    conversationId: string,
    mode: StoredConversation['mode'],
    now: Date,
    event?: EventEnvelope,
  ): Promise<void>;
  /** Menulis pesan hanya bila event belum pernah diproses. false bila duplikat. */
  addMessageOnce(eventId: string, message: StoredMessage, event?: EventEnvelope): Promise<boolean>;
  listRecent(buyerId?: string): Promise<(StoredConversation & { lastMessage: string | null })[]>;
  deleteIdleBefore(before: Date): Promise<number>;
}
