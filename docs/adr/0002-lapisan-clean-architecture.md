# ADR 0002: Lapisan clean architecture dan DI manual

Status: diterima

## Keputusan

Tiap service punya `domain`, `application`, `infrastructure`, `interface`. Dependensi hanya mengarah
ke dalam. Perakitan dilakukan manual di `src/main.ts` (composition root), tanpa container DI.

| Lapisan        | Isi                                 | Boleh mengimpor              |
| -------------- | ----------------------------------- | ---------------------------- |
| domain         | aturan bisnis murni                 | domain                       |
| application    | use case dan port                   | domain, application          |
| infrastructure | adapter: database, HTTP client, LLM | application, domain, library |
| interface      | route HTTP, consumer event          | application, domain, library |

## Alternatif

- **NestJS dengan DI bawaan:** banyak dipakai industri, tetapi perakitannya tersembunyi di dekorator.
- **Struktur per fitur tanpa lapisan:** lebih ringkas, tetapi aturan bisnis cepat terikat ke database.

## Konsekuensi

Lebih banyak berkas untuk fitur kecil. Sebagai gantinya, domain bisa diuji tanpa infrastruktur dan
arah dependensi diperiksa otomatis (`pnpm lint:arch`, dibuktikan `pnpm test:arch`).
Folder dibuat saat ada isinya; `domain/` baru muncul di fase 2.
