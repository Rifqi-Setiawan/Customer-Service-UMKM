# Fase 0: Fondasi

## Apa yang dibangun

- Monorepo pnpm + Turborepo, TypeScript strict.
- Gerbang kualitas: ESLint type-aware, Prettier, dependency-cruiser, Vitest, commitlint, gitleaks.
- `platform`: config, logger dengan redaksi, error, HTTP server, health, graceful shutdown.
- Dua service kerangka: `catalog` dan `gateway`.
- Dockerfile multi-stage, Compose, CI.

## Kenapa begitu

- **Config divalidasi saat start.** Lebih baik gagal di awal dengan nama variabel yang jelas daripada
  gagal di tengah request. Nilainya tidak dicetak karena bisa berupa rahasia.
- **Satu bentuk error.** Klien cukup menangani satu format, dan detail error tak terduga tidak bocor.
- **Liveness dipisah dari readiness.** Gateway yang dependensinya mati masih "hidup": me-restart-nya
  tidak memperbaiki apa pun.
- **Timeout di setiap panggilan jaringan.** Dependensi yang menggantung lebih berbahaya daripada
  yang mati, karena request menumpuk.
- **Aturan arsitektur dites.** Aturan yang tidak pernah terbukti menolak pelanggaran bisa saja
  tidak bekerja. Saat dibuat, tes ini memang menemukan konfigurasi yang salah.

## Pelajaran dari bug

Tes graceful shutdown gagal: `close()` hanya memutus sambungan keep-alive yang saat itu menganggur.
Sambungan yang baru menganggur setelah membalas request terakhir tetap terbuka sampai timeout.
Perbaikannya ada di `packages/platform/src/http-server.ts`: saat sedang menutup, balasan dikirim
dengan `connection: close`. Coba hapus hook itu, jalankan tes, dan lihat sendiri.

## Uji pemahaman

1. Kenapa `buildHealthReport` tetap memakai `Promise.race` padahal sudah memberi `AbortSignal`?
2. Apa yang terjadi kalau `x-request-id` dari klien dipercaya tanpa divalidasi?
3. Kenapa closer pada shutdown dijalankan berurutan, bukan paralel?
4. Lapisan mana yang boleh mengimpor `fetch`? Kenapa probe HTTP ada di `infrastructure`?
5. Apa bedanya akibat liveness gagal dan readiness gagal di orkestrator container?
