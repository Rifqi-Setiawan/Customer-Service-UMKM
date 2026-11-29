import { describe, expect, it } from 'vitest';
import { addDays, todayInJakarta } from '../src/domain/calendar.js';
import { DomainError } from '../src/domain/errors.js';
import { checkOrderable, normalizeItems } from '../src/domain/pickup-rules.js';
import type { Product } from '../src/domain/product.js';

const product = (over: Partial<Product>): Product => ({
  id: 'brownies',
  name: 'Brownies',
  description: '',
  priceRupiah: 70_000,
  kind: 'preorder',
  leadDays: 2,
  dailyCapacity: 5,
  active: true,
  ...over,
});
const today = '2026-11-29';
const code = (run: () => unknown): string | undefined => {
  try {
    run();
  } catch (error) {
    return error instanceof DomainError ? error.code : 'other';
  }
  return undefined;
};
const order = (products: Product[], date: string) => () => {
  checkOrderable(
    products,
    products.map((p) => ({ productId: p.id, quantity: 1 })),
    date,
    today,
  );
};

describe('calendar', () => {
  it('uses the Jakarta date, not UTC', () => {
    expect(todayInJakarta(new Date('2026-11-29T17:00:00Z'))).toBe('2026-11-30');
    expect(todayInJakarta(new Date('2026-11-29T16:59:59Z'))).toBe('2026-11-29');
  });
  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });
});

describe('pickup rules', () => {
  const ready = product({ id: 'nastar', kind: 'ready', leadDays: 0 });

  it('allows a preorder exactly at its lead time', () => {
    expect(code(order([product({})], '2026-12-01'))).toBeUndefined();
  });
  it('rejects a preorder inside its lead time', () => {
    expect(code(order([product({})], '2026-11-30'))).toBe('LEAD_TIME');
  });
  it('allows ready stock only today', () => {
    expect(code(order([ready], today))).toBeUndefined();
    expect(code(order([ready], '2026-11-30'))).toBe('READY_ONLY_TODAY');
  });
  it('rejects past dates', () => {
    expect(code(order([ready], '2026-11-28'))).toBe('PAST_DATE');
  });
  it.each(['2026-02-30', 'besok', '2026-1-1'])('rejects the impossible date %s', (date) => {
    expect(code(order([ready], date))).toBe('INVALID_DATE');
  });
  it('rejects mixing ready and preorder items', () => {
    expect(code(order([ready, product({})], '2026-12-01'))).toBe('MIXED_KINDS');
  });
  it('rejects unknown and inactive products', () => {
    expect(
      code(() => {
        checkOrderable([], [{ productId: 'x', quantity: 1 }], today, today);
      }),
    ).toBe('PRODUCT_NOT_FOUND');
    expect(code(order([product({ active: false })], '2026-12-05'))).toBe('PRODUCT_INACTIVE');
  });
  it('merges duplicate lines and sorts by product so locks are taken in one order', () => {
    expect(
      normalizeItems([
        { productId: 'b', quantity: 1 },
        { productId: 'a', quantity: 2 },
        { productId: 'b', quantity: 3 },
      ]),
    ).toEqual([
      { productId: 'a', quantity: 2 },
      { productId: 'b', quantity: 4 },
    ]);
  });
  it.each([0, -1, 1.5, 101])('rejects quantity %s', (quantity) => {
    expect(code(() => normalizeItems([{ productId: 'a', quantity }]))).toBe('INVALID_QUANTITY');
  });
  it('rejects an empty order', () => {
    expect(code(() => normalizeItems([]))).toBe('INVALID_QUANTITY');
  });
});
