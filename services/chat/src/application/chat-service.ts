import { randomUUID } from 'node:crypto';
import {
  CHAT_MESSAGE_POSTED,
  orderEventSchema,
  type ChatMessage,
  type ChatMessagePosted,
  type EventEnvelope,
} from '@toko/contracts';
import { newEvent } from '@toko/platform';
import { ChatError } from '../domain/errors.js';
import { orderNotice } from '../domain/order-notice.js';
import type { AssistantAnswer, AssistantGateway } from './ports/assistant-gateway.js';
import type { ChatRepository, StoredConversation, StoredMessage } from './ports/chat-repository.js';

const HISTORY = 20;
const PER_MINUTE = 6;
const PER_DAY = 60;
const UNREACHABLE: AssistantAnswer = {
  text: 'Maaf, asisten otomatis sedang gangguan. Pesan kamu sudah diteruskan ke penjual.',
  handoff: true,
  draftOrderId: null,
  degraded: true,
};

export interface LiveUpdates {
  publish(conversationId: string, message: ChatMessage): void;
}

export const toChatMessage = (m: StoredMessage): ChatMessage => ({
  id: m.id,
  conversationId: m.conversationId,
  role: m.role,
  content: m.content,
  draftOrderId: m.draftOrderId,
  createdAt: m.createdAt.toISOString(),
});

export function createChatService(deps: {
  repository: ChatRepository;
  assistant: AssistantGateway;
  live: LiveUpdates;
  clock: () => Date;
}) {
  const { repository, assistant, live, clock } = deps;

  const posted = (conversation: Pick<StoredConversation, 'buyerId'>, stored: StoredMessage) =>
    newEvent(
      CHAT_MESSAGE_POSTED,
      { buyerId: conversation.buyerId, message: toChatMessage(stored) } satisfies ChatMessagePosted,
      stored.createdAt,
    );

  async function post(
    conversation: Pick<StoredConversation, 'id' | 'buyerId'>,
    role: StoredMessage['role'],
    content: string,
    draftOrderId: string | null = null,
  ): Promise<ChatMessage> {
    const stored: StoredMessage = {
      id: randomUUID(),
      conversationId: conversation.id,
      role,
      content,
      draftOrderId,
      createdAt: clock(),
    };
    await repository.addMessage(stored, posted(conversation, stored));
    const message = toChatMessage(stored);
    live.publish(conversation.id, message);
    return message;
  }

  async function handOff(conversationId: string, buyerId: string): Promise<void> {
    await repository.setMode(
      conversationId,
      'human',
      clock(),
      newEvent('conversation.handoff_requested', { conversationId, buyerId }, clock()),
    );
  }

  return {
    async open(buyerId: string) {
      const conversation = await repository.findOrCreate(buyerId, clock());
      return {
        conversation,
        messages: (await repository.messages(conversation.id, 50)).map(toChatMessage),
      };
    },

    /**
     * Menyimpan pesan pembeli lalu, bila bot aktif, jawabannya. null bila penjual yang menangani.
     * onBuyerMessage dipanggil segera, sebelum jawaban dibuat.
     */
    async send(
      buyerId: string,
      text: string,
      onDelta: (text: string) => void,
      onBuyerMessage: (message: ChatMessage) => void = () => undefined,
    ): Promise<ChatMessage | null> {
      const now = clock();
      const conversation = await repository.findOrCreate(buyerId, now);
      const lastMinute = await repository.countBuyerMessagesSince(
        conversation.id,
        new Date(now.getTime() - 60_000),
      );
      const lastDay = await repository.countBuyerMessagesSince(
        conversation.id,
        new Date(now.getTime() - 86_400_000),
      );
      if (lastMinute >= PER_MINUTE || lastDay >= PER_DAY) {
        throw new ChatError('RATE_LIMITED', 'Terlalu banyak pesan, tunggu sebentar ya');
      }

      const question = await post(conversation, 'buyer', text);
      onBuyerMessage(question);
      if (conversation.mode === 'human') return null;

      const history = (await repository.messages(conversation.id, HISTORY)).map(
        ({ role, content }) => ({ role, content }),
      );
      let answer: AssistantAnswer;
      try {
        answer = await assistant.reply({ buyerId, turnId: question.id, history }, onDelta);
      } catch {
        answer = UNREACHABLE;
        onDelta(answer.text);
      }
      const reply = await post(conversation, 'bot', answer.text, answer.draftOrderId);
      if (answer.handoff) await handOff(conversation.id, buyerId);
      return reply;
    },

    listForSeller: (buyerId?: string) => repository.listRecent(buyerId),
    async messagesForSeller(conversationId: string): Promise<ChatMessage[]> {
      if (!(await repository.find(conversationId))) {
        throw new ChatError('CONVERSATION_NOT_FOUND', 'Percakapan tidak ada');
      }
      return (await repository.messages(conversationId, 100)).map(toChatMessage);
    },

    async sellerSend(conversationId: string, text: string): Promise<ChatMessage> {
      const conversation = await repository.find(conversationId);
      if (!conversation) {
        throw new ChatError('CONVERSATION_NOT_FOUND', 'Percakapan tidak ada');
      }
      // Penjual yang membalas otomatis mengambil alih, supaya bot tidak menyela.
      await repository.setMode(conversationId, 'human', clock());
      return post(conversation, 'seller', text);
    },

    async setMode(conversationId: string, mode: 'bot' | 'human'): Promise<void> {
      if (!(await repository.find(conversationId))) {
        throw new ChatError('CONVERSATION_NOT_FOUND', 'Percakapan tidak ada');
      }
      await repository.setMode(conversationId, mode, clock());
    },

    /** Job demo: percakapan yang diam 3 hari dihapus. */
    purgeIdle: (): Promise<number> =>
      repository.deleteIdleBefore(new Date(clock().getTime() - 3 * 86_400_000)),

    async onOrderEvent(event: EventEnvelope): Promise<void> {
      const order = orderEventSchema.parse(event.data);
      const text = orderNotice(event.type, order.code, order.status);
      if (!text) return;
      const conversation = await repository.findByBuyer(order.buyerId);
      if (!conversation) return;
      const stored: StoredMessage = {
        id: randomUUID(),
        conversationId: conversation.id,
        role: 'system',
        content: text,
        draftOrderId: null,
        createdAt: clock(),
      };
      if (await repository.addMessageOnce(event.id, stored, posted(conversation, stored))) {
        live.publish(conversation.id, toChatMessage(stored));
      }
    },
  };
}

export type ChatService = ReturnType<typeof createChatService>;
