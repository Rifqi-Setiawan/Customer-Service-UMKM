# Fase 4: Chat dan AI

## Apa yang dibangun

- `ai`: asisten dengan tool, basis pengetahuan pgvector, streaming, batas token harian, circuit breaker,
  evaluasi (`pnpm --filter @toko/ai eval`).
- `chat`: percakapan, mode bot/manusia, batas kecepatan, live update lewat SSE, notifikasi pesanan
  dengan inbox supaya tidak ganda.

## Kenapa begitu

- **Model tidak memegang fakta.** Harga dan stok selalu hasil tool; model hanya menyusun kalimat.
- **Model tidak bisa membuat pesanan sah.** Ia hanya membuat draft; tombol Konfirmasi memanggil
  `order` langsung tanpa LLM.
- **Identitas dari sistem.** `buyerId` disisipkan ke tool oleh kode, bukan diisi model, jadi prompt
  injection tidak bisa memakai identitas orang lain.
- **Kesalahan tool dikembalikan ke model.** Model bisa menjelaskan "tanggal tidak valid" daripada
  percakapan putus.
- **Gagal dengan jujur.** Tanpa model, anggaran habis, atau model error: pembeli diberi tahu dan
  percakapan diteruskan ke penjual.
- **Embedding hashing.** Tanpa penyedia embedding, kata dan potongan 3 huruf di-hash ke vektor 256
  dimensi. Cukup untuk katalog kecil; port `EmbeddingClient` memudahkan menggantinya.

## Batasan yang diketahui

- Live update SSE hanya bekerja untuk satu instance `chat`.
- Evaluasi butuh model sungguhan, jadi tidak jalan di CI.

## Uji pemahaman

1. Kenapa `MAX_ROUNDS` perlu ada?
2. Apa yang terjadi kalau `turnId` tidak dipakai sebagai kunci idempotensi draft?
3. Kenapa circuit breaker mengumpulkan seluruh stream sebelum meneruskannya, dan apa harganya?
4. Bagaimana kamu mengukur apakah prompt baru lebih baik daripada yang lama?
