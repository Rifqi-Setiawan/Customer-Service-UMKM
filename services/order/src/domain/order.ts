// State machine pesanan. Murni: waktu diberikan dari luar dan event dikembalikan, bukan dikirim.
import { OrderError } from './errors.js';

export const DRAFT_MINUTES = 15;
export const PAYMENT_MINUTES = 60;

export type OrderStatus =
  | 'draft'
  | 'reserving'
  | 'awaiting_payment'
  | 'confirmed'
  | 'in_production'
  | 'ready'
  | 'completed'
  | 'rejected'
  | 'expired'
  | 'cancelled';

export interface OrderItem {
  productId: string;
  name: string;
  /** Dikunci saat draft dibuat. */
  unitPrice: number;
  quantity: number;
}

export interface Order {
  id: string;
  code: string;
  buyerId: string;
  buyerName: string | null;
  status: OrderStatus;
  kind: 'ready' | 'preorder';
  pickupDate: string;
  items: OrderItem[];
  total: number;
  createdAt: Date;
  expiresAt: Date | null;
  /** Untuk optimistic locking. */
  version: number;
}

export type OrderAction =
  | { type: 'confirm'; buyerName: string }
  | {
      type:
        | 'reserved'
        | 'reject'
        | 'pay'
        | 'expire'
        | 'cancel_by_buyer'
        | 'cancel_by_seller'
        | 'start_production'
        | 'mark_ready'
        | 'complete';
    };

export interface DomainEvent {
  type: string;
  data: {
    orderId: string;
    code: string;
    buyerId: string;
    status: OrderStatus;
    releaseStock: boolean;
  };
}

const plusMinutes = (date: Date, minutes: number): Date =>
  new Date(date.getTime() + minutes * 60_000);

export function createDraft(
  input: Pick<Order, 'id' | 'code' | 'buyerId' | 'pickupDate' | 'kind' | 'items'>,
  now: Date,
): Order {
  return {
    ...input,
    buyerName: null,
    status: 'draft',
    total: input.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    createdAt: now,
    expiresAt: plusMinutes(now, DRAFT_MINUTES),
    version: 0,
  };
}

/** Pre-order cukup DP 50% (dibulatkan ke atas); produk siap dibayar penuh. */
export function amountDue(order: Order): number {
  return order.kind === 'preorder' ? Math.ceil(order.total / 2) : order.total;
}

const isPast = (order: Order, now: Date): boolean =>
  order.expiresAt !== null && now > order.expiresAt;

interface Transition {
  from: OrderStatus[];
  to: OrderStatus;
  event: string;
  expiresAfterMinutes?: number;
  allowed?: (order: Order) => boolean;
}

const TRANSITIONS: Record<OrderAction['type'], Transition> = {
  confirm: { from: ['draft'], to: 'reserving', event: 'order.status_changed' },
  reserved: {
    from: ['reserving'],
    to: 'awaiting_payment',
    event: 'order.awaiting_payment',
    expiresAfterMinutes: PAYMENT_MINUTES,
  },
  reject: { from: ['reserving'], to: 'rejected', event: 'order.rejected' },
  pay: { from: ['awaiting_payment'], to: 'confirmed', event: 'order.paid' },
  expire: { from: ['draft', 'awaiting_payment'], to: 'expired', event: 'order.expired' },
  cancel_by_buyer: {
    from: ['draft', 'awaiting_payment'],
    to: 'cancelled',
    event: 'order.cancelled',
  },
  cancel_by_seller: {
    from: ['confirmed', 'in_production'],
    to: 'cancelled',
    event: 'order.cancelled',
  },
  start_production: {
    from: ['confirmed'],
    to: 'in_production',
    event: 'order.status_changed',
    allowed: (order) => order.kind === 'preorder',
  },
  mark_ready: {
    from: ['confirmed', 'in_production'],
    to: 'ready',
    event: 'order.status_changed',
    allowed: (order) => order.kind === 'ready' || order.status === 'in_production',
  },
  complete: { from: ['ready'], to: 'completed', event: 'order.completed' },
};

export function applyAction(
  order: Order,
  action: OrderAction,
  now: Date,
): { order: Order; events: DomainEvent[] } {
  const rule = TRANSITIONS[action.type];
  const allowed =
    rule.from.includes(order.status) &&
    (rule.allowed?.(order) ?? true) &&
    (action.type !== 'expire' || isPast(order, now));
  if (!allowed) {
    throw new OrderError('INVALID_TRANSITION', `${action.type} dari status ${order.status}`);
  }
  if ((action.type === 'confirm' || action.type === 'pay') && isPast(order, now)) {
    throw new OrderError('EXPIRED', 'Batas waktunya sudah lewat');
  }

  const next: Order = {
    ...order,
    status: rule.to,
    buyerName: action.type === 'confirm' ? action.buyerName : order.buyerName,
    expiresAt: rule.expiresAfterMinutes
      ? plusMinutes(now, rule.expiresAfterMinutes)
      : action.type === 'confirm'
        ? order.expiresAt
        : null,
  };
  const event: DomainEvent = {
    type: rule.event,
    data: {
      orderId: order.id,
      code: order.code,
      buyerId: order.buyerId,
      status: rule.to,
      releaseStock: order.status !== 'in_production',
    },
  };
  return { order: next, events: [event] };
}
