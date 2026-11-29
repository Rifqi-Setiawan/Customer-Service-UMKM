# ADR 0003: OpenTelemetry, dikirim ke layanan luar

Status: diterima

## Konteks

Lima service saling memanggil lewat HTTP dan event. Tanpa trace, satu pesan chat yang lambat sulit
dilacak. VPS dipakai bersama dan disknya terbatas.

## Keputusan

OpenTelemetry di setiap service (trace dan metrik, OTLP/HTTP). Endpoint diatur lewat env; tanpa
endpoint, telemetri mati. Pengembangan lokal memakai Jaeger (profil `observability`). Produksi
mengirim ke layanan luar (misalnya Grafana Cloud) supaya tidak memakan disk VPS.

## Alternatif

- **Grafana/Loki/Tempo di VPS:** lengkap, tetapi butuh beberapa GB disk dan RAM.
- **Log saja:** murah, tetapi tidak menunjukkan di service mana waktu habis.

## Konsekuensi

Tambahan dependensi di `platform`. Event membawa `traceparent`, jadi format amplop berubah (opsional,
kompatibel ke belakang).
