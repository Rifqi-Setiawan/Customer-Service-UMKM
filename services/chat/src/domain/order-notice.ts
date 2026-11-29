/** Kalimat yang ditulis ke percakapan pembeli saat status pesanannya berubah. */
const NOTICES: Record<string, (code: string) => string> = {
  'order.awaiting_payment': (c) => `Pesanan ${c} sudah dicadangkan. Silakan bayar dalam 60 menit.`,
  'order.paid': (c) => `Pembayaran pesanan ${c} diterima. Terima kasih!`,
  'order.rejected': (c) =>
    `Maaf, stok untuk pesanan ${c} ternyata tidak cukup. Pesanan dibatalkan.`,
  'order.expired': (c) => `Pesanan ${c} batal otomatis karena melewati batas waktu.`,
  'order.cancelled': (c) => `Pesanan ${c} dibatalkan.`,
  'order.completed': (c) => `Pesanan ${c} sudah diambil. Selamat menikmati!`,
};

const STATUS: Record<string, string> = {
  in_production: 'sedang dibuat',
  ready: 'siap diambil',
};

export function orderNotice(type: string, code: string, status: string): string | undefined {
  const notice = NOTICES[type];
  if (notice) return notice(code);
  const label = STATUS[status];
  return type === 'order.status_changed' && label ? `Pesanan ${code} ${label}.` : undefined;
}
