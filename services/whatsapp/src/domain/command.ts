/**
 * WhatsApp tidak punya tombol seperti kartu pesanan di web, jadi konfirmasi, bayar, dan batal
 * diketik sebagai perintah. Perintah ini memanggil service order langsung, tanpa lewat AI,
 * sehingga isi chat tidak pernah bisa membuat atau membayar pesanan dengan sendirinya.
 */
export type BuyerCommand =
  | { type: 'confirm'; name: string }
  | { type: 'pay' }
  | { type: 'cancel' }
  | { type: 'chat'; text: string };

const CONFIRM = /^konfirmasi\b\s*(.*)$/i;
const PAY = /^bayar$/i;
const CANCEL = /^batal(kan)?$/i;

export function parseCommand(text: string): BuyerCommand {
  const trimmed = text.trim();
  const confirm = CONFIRM.exec(trimmed);
  if (confirm) return { type: 'confirm', name: (confirm[1] ?? '').trim().slice(0, 40) };
  if (PAY.test(trimmed)) return { type: 'pay' };
  if (CANCEL.test(trimmed)) return { type: 'cancel' };
  return { type: 'chat', text: trimmed };
}
