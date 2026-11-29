# Fase 2–3: Stok, pesanan, saga

## Apa yang dibangun

- `catalog`: produk, stok siap, kapasitas per tanggal, reservasi idempoten.
- `order`: state machine, draft dengan harga terkunci, DP simulasi, kedaluwarsa, saga.
- `platform`: migrasi SQL, outbox, event bus NATS JetStream dengan dead letter.

## Kenapa begitu

- **Update bersyarat, bukan baca lalu tulis.** `UPDATE ... WHERE sisa >= n` membuat database yang
  memutuskan pemenang. Ditambah `CHECK` sebagai pertahanan terakhir.
- **Urutan kunci tetap.** Item diurutkan per produk supaya dua transaksi tidak saling menunggu.
- **orderId sebagai kunci idempotensi.** Permintaan yang hasilnya tidak jelas boleh diulang.
- **Tombstone.** Perintah lepas bisa tiba sebelum reservasi yang terlambat; penandanya menolak
  reservasi susulan.
- **Optimistic locking pada pesanan.** Tombol ditekan dua kali, atau bayar balapan dengan
  kedaluwarsa: hanya satu perubahan yang menang.
- **Transactional outbox.** Tanpa itu, proses bisa mati di antara commit database dan kirim event.
- **Minimal sekali terkirim.** Karena bisa ganda, setiap penerima harus idempoten.

## Perilaku yang perlu diketahui

Kalau `catalog` mati sebelum konfirmasi, pesanan tetap `draft` dan pembeli mendapat 503. Status
`reserving` hanya dipakai bila permintaan reservasi sudah dikirim tetapi hasilnya tidak diketahui.

## Uji pemahaman

1. Hapus pengurutan di `normalizeItems`, jalankan tes deadlock berulang kali. Apa yang terjadi?
2. Kenapa `replay` diperiksa sebelum aturan tanggal?
3. Apa yang rusak kalau outbox ditandai terkirim sebelum `publish` berhasil?
4. Kenapa `cancel` tidak memanggil `catalog` lewat HTTP langsung?
5. Kapan saga koreografi lebih cocok daripada orkestrasi seperti di sini?
