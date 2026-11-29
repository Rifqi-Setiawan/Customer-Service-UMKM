# Fase 5: Gateway, web, dan mode demo

## Apa yang dibangun

- `gateway` sebagai satu-satunya pintu publik: cookie pembeli bertanda tangan, login penjual (argon2id,
  sesi di database), akun penjual demo, batas request, perlindungan CSRF, CSP, dan web statis.
- Web React: chat pembeli dengan kartu pesanan, dashboard penjual (pesanan, chat, produk).
- Reset demo: stok produk siap diisi ulang harian, pesanan selesai disimpan 7 hari, chat diam 3 hari.
- E2E Playwright dengan LLM tiruan (`compose.e2e.yml`).

## Kenapa begitu

- **Identitas pembeli dari cookie bertanda tangan.** Pembeli tidak bisa memilih id orang lain.
- **Sesi disimpan sebagai hash.** Database bocor tidak memberi sesi yang bisa dipakai.
- **Login user tak dikenal tetap menghitung hash.** Waktu respons tidak membocorkan username mana yang ada.
- **Header `x-requested-with` wajib untuk perubahan.** Situs lain tidak bisa mengirimnya tanpa izin CORS.
- **Akun demo dibatasi kebijakan di domain gateway** (`can`), bukan disebar di route.
- **LLM tiruan untuk E2E.** Tes yang memakai model sungguhan akan acak hasilnya dan memakan biaya.

## Pelajaran dari bug

Live update tidak muncul di browser. Penyebabnya: Node baru mengirim header saat ada data pertama,
jadi koneksi SSE terlihat menggantung sampai pesan atau heartbeat 25 detik pertama, dan pesan sebelum
itu hilang. Perbaikannya: kirim komentar `: connected` segera, dan web memuat ulang percakapan setiap
kali tersambung. Tesnya ada di `services/chat/test/events.test.ts`.

## Uji pemahaman

1. Kenapa cookie sesi penjual memakai `sameSite: strict` sedangkan cookie pembeli `lax`?
2. Apa yang terjadi kalau `can` lupa dipanggil di satu route? Bagaimana mencegahnya?
3. Kenapa E2E tidak dijalankan di dalam `pnpm test`?
