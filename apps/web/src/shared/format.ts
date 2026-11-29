export const rupiah = (n: number): string => `Rp${n.toLocaleString('id-ID')}`;

const STATUS: Record<string, string> = {
  draft: 'Draft',
  reserving: 'Mengecek stok',
  awaiting_payment: 'Menunggu pembayaran',
  confirmed: 'Dibayar',
  in_production: 'Sedang dibuat',
  ready: 'Siap diambil',
  completed: 'Selesai',
  rejected: 'Stok tidak cukup',
  expired: 'Kedaluwarsa',
  cancelled: 'Dibatalkan',
};

export const orderStatusLabel = (status: string): string => STATUS[status] ?? status;

export const dateLabel = (iso: string): string =>
  new Date(`${iso}T00:00:00+07:00`).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
