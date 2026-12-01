import { describe, expect, it } from 'vitest';
import { can } from '../src/domain/policy.js';

const owner = { role: 'owner' as const, buyerId: 'b1' };
const demo = { role: 'demo' as const, buyerId: 'b1' };

describe('seller policy', () => {
  it('lets the owner do everything', () => {
    expect(can(owner, { type: 'edit_products' })).toBe(true);
    expect(can(owner, { type: 'manage_whatsapp' })).toBe(true);
    expect(can(owner, { type: 'handle_buyer', buyerId: 'someone' })).toBe(true);
  });
  it('limits the demo seller to the visitor’s own buyer data', () => {
    expect(can(demo, { type: 'edit_products' })).toBe(false);
    expect(can(demo, { type: 'manage_whatsapp' })).toBe(false);
    expect(can(demo, { type: 'handle_buyer', buyerId: 'b1' })).toBe(true);
    expect(can(demo, { type: 'handle_buyer', buyerId: 'someone' })).toBe(false);
    expect(can({ role: 'demo', buyerId: null }, { type: 'handle_buyer', buyerId: 'b1' })).toBe(
      false,
    );
  });
});
