/** Pengetahuan toko fiktif "Dapur Manis". Semua alamat dan kontak sengaja fiktif. */
export const STORE_NAME = 'Dapur Manis';

export const STORE_POLICY: readonly { slug: string; title: string; content: string }[] = [
  {
    slug: 'jam-buka',
    title: 'Jam buka dan pengambilan',
    content:
      'Toko buka Senin–Sabtu pukul 08.00–17.00 WIB, Minggu libur. Pesanan diambil sendiri di toko sesuai tanggal ambil. Tidak ada layanan antar.',
  },
  {
    slug: 'lokasi',
    title: 'Lokasi toko',
    content: 'Dapur Manis adalah toko fiktif untuk demo. Alamat contoh: Jl. Contoh No. 1, Bandung.',
  },
  {
    slug: 'pembayaran',
    title: 'Cara bayar dan DP',
    content:
      'Pre-order dibayar DP 50% setelah pesanan dikonfirmasi; sisanya dibayar saat ambil. Produk siap dibayar penuh. Batas bayar 60 menit setelah konfirmasi, lewat dari itu pesanan batal otomatis. Di demo ini pembayaran hanya simulasi lewat tombol Bayar.',
  },
  {
    slug: 'pre-order',
    title: 'Aturan pre-order',
    content:
      'Setiap produk pre-order punya batas pesan minimal (misalnya H-2) dan kuota produksi per hari. Produk siap hanya bisa diambil di hari yang sama. Produk siap dan pre-order dipesan terpisah.',
  },
  {
    slug: 'pembatalan',
    title: 'Pembatalan dan perubahan',
    content:
      'Pembeli bisa membatalkan sendiri sebelum membayar. Setelah membayar, pembatalan dan perubahan harus lewat penjual dan DP bisa hangus bila kue sudah diproduksi.',
  },
  {
    slug: 'penyimpanan',
    title: 'Penyimpanan dan daya tahan',
    content:
      'Daya tahan tiap kue tertulis di deskripsi produk. Simpan di wadah tertutup, jauh dari sinar matahari. Kue berbahan santan sebaiknya disimpan di kulkas.',
  },
  {
    slug: 'alergen',
    title: 'Alergen',
    content:
      'Semua kue diproduksi di dapur yang sama yang juga mengolah telur, susu, gluten, dan kacang. Kandungan tiap produk tertulis di deskripsinya. Kami tidak bisa menjamin bebas alergen.',
  },
];
