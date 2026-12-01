/** Teks chat memakai Markdown sederhana; WhatsApp punya gaya sendiri (*tebal*, _miring_). */
export function toWhatsApp(markdown: string): string {
  return markdown
    .replace(/\*\*(.+?)\*\*/g, '*$1*')
    .replace(/__(.+?)__/g, '_$1_')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .trim();
}

const rupiah = (n: number): string => `Rp${n.toLocaleString('id-ID')}`;

export interface DraftSummary {
  code: string;
  kind: 'ready' | 'preorder';
  pickupDate: string;
  total: number;
  amountDue: number;
  items: { name: string; quantity: number; unitPrice: number }[];
}

/** Ringkasan draft plus cara mengonfirmasi, pengganti kartu pesanan di web. */
export function draftCard(order: DraftSummary): string {
  const lines = order.items.map(
    (i) => `• ${String(i.quantity)}× ${i.name} — ${rupiah(i.unitPrice * i.quantity)}`,
  );
  const due = order.kind === 'preorder' ? `\nDP 50%: ${rupiah(order.amountDue)}` : '';
  return [
    `*Draft pesanan ${order.code}*`,
    ...lines,
    `Ambil: ${order.pickupDate}`,
    `Total: ${rupiah(order.total)}${due}`,
    '',
    'Balas *KONFIRMASI <nama panggilan>* untuk memesan, atau *BATAL*.',
  ].join('\n');
}

export function paymentHint(order: Pick<DraftSummary, 'code' | 'amountDue'>): string {
  return (
    `Pesanan ${order.code} sedang dicek stoknya. Setelah dicadangkan, balas *BAYAR* untuk ` +
    `membayar ${rupiah(order.amountDue)} (simulasi), atau *BATAL*.`
  );
}

export function withSender(role: 'bot' | 'seller' | 'system', text: string): string {
  return role === 'seller' ? `*Penjual:* ${text}` : text;
}
