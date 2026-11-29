# ADR 0001: Microservices, bukan modular monolith

Status: diterima

## Konteks

Proyek ini dibuat untuk portfolio dan belajar. Domainnya kecil (satu toko kue fiktif), dikerjakan
satu orang, dan dijalankan di satu server.

## Keputusan

Lima service: gateway, catalog, order, chat, ai. Satu monorepo. Satu PostgreSQL dengan database dan
user terpisah per service. Komunikasi HTTP untuk yang butuh jawaban segera, NATS JetStream untuk event.

## Alternatif

- **Modular monolith:** lebih sederhana dan paling masuk akal untuk skala ini. Tidak dipilih karena
  tujuan belajarnya justru mencakup saga, outbox, idempotensi, dan tracing lintas proses.
- **Full-stack Next.js:** paling cepat, tetapi logika bisnis mudah tercampur dengan framework.

## Konsekuensi

- Infrastruktur, debugging, dan deploy lebih rumit dari yang dibutuhkan bisnisnya. Ini disengaja,
  dan harus jujur disebut saat menjelaskan proyek.
- Tidak boleh berbagi tabel atau mengimpor kode service lain; aturan ini ditegakkan
  dependency-cruiser.
- Yang dibagi hanya `packages/contracts` (skema) dan `packages/platform` (teknis).
