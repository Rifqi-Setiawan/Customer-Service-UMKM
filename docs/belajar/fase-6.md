# Fase 6: Observability, backup, uji beban

## Apa yang dibangun

- OpenTelemetry di semua service: trace HTTP, fetch, dan query Postgres, termasuk menyambung lewat
  event NATS (`traceparent` di amplop event). `trace_id` ikut tercatat di setiap baris log.
- Backup harian per database (`deploy/backup.sh`) dan latihan restore (`deploy/restore-check.sh`).
- Uji beban (`scripts/load-test.mjs`).

## Bukti

- Satu trace dari satu pesan chat yang membuat draft lalu konfirmasi: 47 span di 5 service
  (gateway, chat, ai, order, catalog), dilihat di Jaeger lokal.
- Backup lima database dipulihkan ke database sementara; jumlah tabel cocok dan data pesanan ikut.
- Uji beban di VPS bersama (4 vCPU, aplikasi lain ikut berjalan), 20 koneksi selama 20 detik:

| Skenario             | req/detik | p50 ms | p97.5 ms | p99 ms | gagal |
| -------------------- | --------- | ------ | -------- | ------ | ----- |
| daftar produk        | 1576      | 10     | 26       | 35     | 0     |
| ketersediaan tanggal | 1251      | 14     | 28       | 34     | 0     |

Angka ini lewat gateway → catalog → Postgres, tanpa LLM. Chat dengan LLM dibatasi oleh model dan
anggaran token, bukan oleh service.

## Kenapa begitu

- **Instrumentasi dimuat lewat `--import`.** Modul http dan pg harus dipatch sebelum dimuat.
- **Konteks trace disimpan di event saat dibuat**, karena outbox mengirimnya belakangan di luar request.
- **Backup ditulis ke folder `.partial` lalu di-rename.** Backup setengah jadi tidak pernah terlihat utuh.
- **Restore dilatih.** Backup yang belum pernah dipulihkan belum terbukti berguna.

## Pelajaran dari kejadian

- Saat membangun image berulang kali di VPS, cache build Docker memenuhi disk sampai 100%. Build
  dipindah ke CI, dan pengembangan di VPS memakai satu image per kali.
- `restore-check.sh` awalnya memakai `docker exec -i`, yang ikut membaca stdin skrip pemanggil.

## Uji pemahaman

1. Kenapa health check tidak ikut di-trace?
2. Apa yang hilang kalau `newEvent` tidak menyimpan `traceparent`?
3. Backup tersimpan di disk yang sama dengan database. Risiko apa yang tersisa, dan bagaimana menutupnya?
