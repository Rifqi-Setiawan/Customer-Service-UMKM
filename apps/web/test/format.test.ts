import { describe, expect, it } from 'vitest';
import { readNdjson } from '../src/shared/api.js';
import { orderStatusLabel, rupiah } from '../src/shared/format.js';

describe('format', () => {
  it('writes rupiah the Indonesian way', () => {
    expect(rupiah(70_000)).toBe('Rp70.000');
    expect(rupiah(1_250_500)).toBe('Rp1.250.500');
  });
  it('labels every order status', () => {
    expect(orderStatusLabel('awaiting_payment')).toBe('Menunggu pembayaran');
    expect(orderStatusLabel('something-new')).toBe('something-new');
  });
});

describe('readNdjson', () => {
  it('parses lines split across chunks', async () => {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('{"type":"delta","te'));
        controller.enqueue(encoder.encode('xt":"Ha"}\n{"type":"done"}\n'));
        controller.close();
      },
    });
    const seen: unknown[] = [];
    await readNdjson(new Response(body), (line) => seen.push(line));
    expect(seen).toEqual([{ type: 'delta', text: 'Ha' }, { type: 'done' }]);
  });
});
