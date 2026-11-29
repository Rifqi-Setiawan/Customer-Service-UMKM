import { describe, expect, it } from 'vitest';
import {
  amountDue,
  applyAction,
  createDraft,
  type Order,
  type OrderAction,
} from '../src/domain/order.js';

const now = new Date('2026-11-29T03:00:00Z');
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000);

const draft = (kind: 'ready' | 'preorder' = 'preorder'): Order =>
  createDraft(
    {
      id: '00000000-0000-4000-8000-000000000001',
      code: 'K001',
      buyerId: 'buyer-1',
      pickupDate: '2026-12-05',
      kind,
      items: [{ productId: 'brownies', name: 'Brownies', unitPrice: 70_001, quantity: 3 }],
    },
    now,
  );

const run = (order: Order, ...actions: OrderAction[]): Order =>
  actions.reduce((current, action) => applyAction(current, action, now).order, order);

const confirm: OrderAction = { type: 'confirm', buyerName: 'Sari' };

describe('order', () => {
  it('starts as a draft that lasts 15 minutes', () => {
    expect(draft()).toMatchObject({ status: 'draft', total: 210_003, version: 0 });
    expect(draft().expiresAt).toEqual(later(15));
  });

  it('asks half up front for preorders, rounded up, and everything for ready stock', () => {
    expect(amountDue(draft())).toBe(105_002);
    expect(amountDue(draft('ready'))).toBe(210_003);
  });

  it('walks a preorder to completion and announces each step', () => {
    const waiting = run(draft(), confirm, { type: 'reserved' });
    expect(waiting.status).toBe('awaiting_payment');
    expect(waiting.expiresAt).toEqual(later(60));

    const paid = applyAction(waiting, { type: 'pay' }, now);
    expect(paid.events.map((e) => e.type)).toEqual(['order.paid']);
    expect(paid.order).toMatchObject({ status: 'confirmed', expiresAt: null });

    const done = run(paid.order, { type: 'start_production' }, { type: 'mark_ready' });
    const completed = applyAction(done, { type: 'complete' }, now);
    expect(completed.order.status).toBe('completed');
    expect(completed.events.map((e) => e.type)).toContain('order.completed');
  });

  it('lets ready stock skip production, and refuses production for it', () => {
    const paid = run(draft('ready'), confirm, { type: 'reserved' }, { type: 'pay' });
    expect(run(paid, { type: 'mark_ready' }).status).toBe('ready');
    expect(() => run(paid, { type: 'start_production' })).toThrow(/INVALID_TRANSITION/);
  });

  it('makes preorders go through production', () => {
    const paid = run(draft(), confirm, { type: 'reserved' }, { type: 'pay' });
    expect(() => run(paid, { type: 'mark_ready' })).toThrow(/INVALID_TRANSITION/);
  });

  it('returns stock when the seller cancels before production, not after', () => {
    const paid = run(draft(), confirm, { type: 'reserved' }, { type: 'pay' });
    const before = applyAction(paid, { type: 'cancel_by_seller' }, now);
    expect(before.events[0]?.data).toMatchObject({ releaseStock: true });
    const producing = run(paid, { type: 'start_production' });
    const after = applyAction(producing, { type: 'cancel_by_seller' }, now);
    expect(after.events[0]?.data).toMatchObject({ releaseStock: false });
  });

  it('lets the buyer cancel only before paying', () => {
    expect(run(draft(), { type: 'cancel_by_buyer' }).status).toBe('cancelled');
    const waiting = run(draft(), confirm, { type: 'reserved' });
    expect(run(waiting, { type: 'cancel_by_buyer' }).status).toBe('cancelled');
    const paid = run(waiting, { type: 'pay' });
    expect(() => run(paid, { type: 'cancel_by_buyer' })).toThrow(/INVALID_TRANSITION/);
  });

  it('refuses to confirm or pay after the deadline', () => {
    expect(() => applyAction(draft(), confirm, later(16))).toThrow(/EXPIRED/);
    const waiting = run(draft(), confirm, { type: 'reserved' });
    expect(() => applyAction(waiting, { type: 'pay' }, later(61))).toThrow(/EXPIRED/);
  });

  it('expires only once the deadline has passed', () => {
    expect(() => applyAction(draft(), { type: 'expire' }, later(14))).toThrow(/INVALID_TRANSITION/);
    const expired = applyAction(draft(), { type: 'expire' }, later(16));
    expect(expired.order.status).toBe('expired');
    expect(expired.events.map((e) => e.type)).toEqual(['order.expired']);
  });

  it('rejects when stock cannot be reserved', () => {
    const rejected = applyAction(run(draft(), confirm), { type: 'reject' }, now);
    expect(rejected.order.status).toBe('rejected');
    expect(rejected.events.map((e) => e.type)).toEqual(['order.rejected']);
  });

  it.each(['completed', 'rejected', 'expired', 'cancelled'] as const)(
    'treats %s as final',
    (status) => {
      for (const type of ['reserved', 'pay', 'reject', 'mark_ready', 'cancel_by_seller'] as const) {
        expect(() => applyAction({ ...draft(), status }, { type }, now)).toThrow(
          /INVALID_TRANSITION/,
        );
      }
    },
  );
});
