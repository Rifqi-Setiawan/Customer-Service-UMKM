import type { Availability, ProductDto } from '@toko/contracts';

/** Toko menolak permintaan dengan alasan yang aman diceritakan ke pembeli. */
export class ShopError extends Error {
  override readonly name = 'ShopError';
}

export interface DraftSummary {
  id: string;
  code: string;
  total: number;
  amountDue: number;
  pickupDate: string;
  items: { name: string; quantity: number; unitPrice: number }[];
}

export interface OrderSummary {
  code: string;
  status: string;
  total: number;
  amountDue: number;
  pickupDate: string;
}

export interface ShopGateway {
  products(): Promise<ProductDto[]>;
  availability(date: string): Promise<Availability>;
  createDraft(
    buyerId: string,
    request: { pickupDate: string; items: { productId: string; quantity: number }[] },
    idempotencyKey: string,
  ): Promise<DraftSummary>;
  myOrders(buyerId: string): Promise<OrderSummary[]>;
}
