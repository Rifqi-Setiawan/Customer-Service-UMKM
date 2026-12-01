import type { ChatMessagePosted, OrderDto } from '@toko/contracts';
import { parseCommand } from '../domain/command.js';
import { Rejected } from '../domain/errors.js';
import { draftCard, paymentHint, toWhatsApp, withSender } from '../domain/format.js';
import type { ChatGateway, ContactStore, Messenger, OrderGateway } from './ports.js';

/** Pembeli dari WhatsApp diberi id berawalan ini, supaya event miliknya mudah dikenali. */
export const WHATSAPP_BUYER_PREFIX = 'wa-';

export class NotConnected extends Error {
  override readonly name = 'NotConnected';
}

const newest = (orders: OrderDto[], statuses: OrderDto['status'][]) =>
  orders
    .filter((o) => statuses.includes(o.status))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

export function createWhatsAppService(deps: {
  messenger: Messenger;
  chat: ChatGateway;
  orders: OrderGateway;
  contacts: ContactStore;
  newBuyerId: () => string;
}) {
  const { messenger, chat, orders, contacts } = deps;

  async function buyerOf(chatId: string): Promise<string> {
    const known = await contacts.buyerFor(chatId);
    if (known) return known;
    const buyerId = `${WHATSAPP_BUYER_PREFIX}${deps.newBuyerId()}`;
    await contacts.register(chatId, buyerId);
    return buyerId;
  }

  async function handle(chatId: string, buyerId: string, text: string): Promise<string | null> {
    const command = parseCommand(text);
    switch (command.type) {
      case 'chat':
        await messenger.typing(chatId).catch(() => undefined);
        await chat.send(buyerId, command.text);
        return null;
      case 'confirm': {
        if (!command.name) return 'Tulis nama panggilanmu, contoh: *KONFIRMASI Sari*';
        const draft = newest(await orders.list(buyerId), ['draft']);
        if (!draft) return 'Belum ada draft pesanan. Ceritakan dulu kue yang mau dipesan ya.';
        return paymentHint(await orders.confirm(buyerId, draft.id, command.name));
      }
      case 'pay': {
        const due = newest(await orders.list(buyerId), ['awaiting_payment']);
        if (!due) return 'Tidak ada pesanan yang menunggu pembayaran.';
        await orders.pay(buyerId, due.id);
        return null; // Konfirmasi pembayaran datang sebagai pesan sistem.
      }
      case 'cancel': {
        const open = newest(await orders.list(buyerId), ['draft', 'awaiting_payment']);
        if (!open) return 'Tidak ada pesanan yang bisa dibatalkan.';
        await orders.cancel(buyerId, open.id);
        return null;
      }
    }
  }

  return {
    /** Pesan masuk dari pembeli. */
    async onIncoming(chatId: string, text: string): Promise<void> {
      if (!text.trim()) return;
      const buyerId = await buyerOf(chatId);
      let reply: string | null;
      try {
        reply = await handle(chatId, buyerId, text);
      } catch (error) {
        if (!(error instanceof Rejected)) throw error;
        reply = error.message;
      }
      if (reply) await messenger.send(chatId, reply);
    },

    /**
     * Pesan yang tersimpan di chat (jawaban asisten, balasan penjual, kabar pesanan) diteruskan
     * ke WhatsApp. Melempar NotConnected supaya event dicoba ulang setelah tersambung lagi.
     */
    async onPosted(eventId: string, posted: ChatMessagePosted): Promise<void> {
      const { buyerId, message } = posted;
      if (!buyerId.startsWith(WHATSAPP_BUYER_PREFIX) || message.role === 'buyer') return;
      const chatId = await contacts.chatFor(buyerId);
      if (!chatId || (await contacts.delivered(eventId))) return;
      if (!messenger.connected()) throw new NotConnected('WhatsApp belum tersambung');

      let text = withSender(message.role, toWhatsApp(message.content));
      if (message.draftOrderId) {
        const draft = await orders.get(buyerId, message.draftOrderId).catch(() => null);
        if (draft?.status === 'draft') text += `\n\n${draftCard(draft)}`;
      }
      await messenger.send(chatId, text);
      await contacts.markDelivered(eventId);
    },
  };
}

export type WhatsAppService = ReturnType<typeof createWhatsAppService>;
