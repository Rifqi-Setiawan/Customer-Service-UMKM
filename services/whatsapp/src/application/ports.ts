import type { OrderDto } from '@toko/contracts';

/** Sambungan ke WhatsApp. chatId adalah JID tujuan balasan (mis. 62812...@s.whatsapp.net). */
export interface Messenger {
  connected(): boolean;
  send(chatId: string, text: string): Promise<void>;
  /** Tanda "sedang mengetik"; boleh gagal tanpa akibat. */
  typing(chatId: string): Promise<void>;
}

export interface ChatGateway {
  /** Mengirim pesan pembeli; jawaban datang terpisah lewat event. Melempar Rejected bila ditolak. */
  send(buyerId: string, text: string): Promise<void>;
}

export interface OrderGateway {
  list(buyerId: string): Promise<OrderDto[]>;
  get(buyerId: string, orderId: string): Promise<OrderDto>;
  confirm(buyerId: string, orderId: string, buyerName: string): Promise<OrderDto>;
  pay(buyerId: string, orderId: string): Promise<OrderDto>;
  cancel(buyerId: string, orderId: string): Promise<OrderDto>;
}

/** Peta chat WhatsApp ↔ id pembeli, plus catatan event yang sudah terkirim. */
export interface ContactStore {
  buyerFor(chatId: string): Promise<string | undefined>;
  register(chatId: string, buyerId: string): Promise<void>;
  chatFor(buyerId: string): Promise<string | undefined>;
  delivered(eventId: string): Promise<boolean>;
  markDelivered(eventId: string): Promise<void>;
}
