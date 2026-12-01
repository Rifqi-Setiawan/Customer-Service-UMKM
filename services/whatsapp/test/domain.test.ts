import { describe, expect, it } from 'vitest';
import { parseCommand } from '../src/domain/command.js';
import { draftCard, toWhatsApp, withSender } from '../src/domain/format.js';

describe('parseCommand', () => {
  it('recognises the order commands in any case', () => {
    expect(parseCommand('KONFIRMASI Sari')).toEqual({ type: 'confirm', name: 'Sari' });
    expect(parseCommand('konfirmasi')).toEqual({ type: 'confirm', name: '' });
    expect(parseCommand(' bayar ')).toEqual({ type: 'pay' });
    expect(parseCommand('Batalkan')).toEqual({ type: 'cancel' });
  });

  it('treats everything else as a question for the assistant', () => {
    expect(parseCommand('bayar pakai apa ya?')).toEqual({
      type: 'chat',
      text: 'bayar pakai apa ya?',
    });
    expect(parseCommand('konfirmasinya gimana')).toEqual({
      type: 'chat',
      text: 'konfirmasinya gimana',
    });
  });

  it('keeps nicknames short', () => {
    const command = parseCommand(`konfirmasi ${'a'.repeat(80)}`);
    expect(command).toEqual({ type: 'confirm', name: 'a'.repeat(40) });
  });
});

describe('format', () => {
  it('turns markdown into WhatsApp styling', () => {
    expect(toWhatsApp('**Brownies** ada\n- satu\n- dua')).toBe('*Brownies* ada\n• satu\n• dua');
  });

  it('marks seller replies', () => {
    expect(withSender('seller', 'Siap kak')).toBe('*Penjual:* Siap kak');
    expect(withSender('bot', 'Halo')).toBe('Halo');
  });

  it('summarises a draft with the commands to continue', () => {
    const card = draftCard({
      code: 'K0001',
      kind: 'preorder',
      pickupDate: '2026-12-07',
      total: 110_000,
      amountDue: 55_000,
      items: [{ name: 'Bolu Pandan', quantity: 2, unitPrice: 55_000 }],
    });
    expect(card).toContain('2× Bolu Pandan — Rp110.000');
    expect(card).toContain('DP 50%: Rp55.000');
    expect(card).toContain('*KONFIRMASI <nama panggilan>*');
  });
});
