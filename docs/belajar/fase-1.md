# Fase 1: Kerangka berjalan

Status: kode siap; dianggap selesai setelah URL publik menjawab dengan SHA dari hasil push.

## Apa yang dibangun

- `deploy.sh` dengan health check, rollback, kunci antar-deploy, dan pembersihan image milik proyek.
- Compose produksi yang dikeraskan.
- Job `publish` dan `deploy` di CI.

## Kenapa begitu

- **Kerangka dideploy sebelum ada fitur.** Masalah DNS, proxy, izin, dan registry muncul saat
  aplikasinya masih sepele, jadi mudah dicari.
- **Health memeriksa versi.** Tanpa itu, container lama yang masih menjawab terlihat seperti sukses.
- **Argumen SSH divalidasi paling awal.** Kunci deploy yang bocor hanya bisa memilih SHA.
- **User deploy tidak masuk grup docker.** Anggota grup itu bisa memasang filesystem host ke
  container, jadi setara root.
- **Compose produksi tidak diperbarui otomatis.** Kalau iya, siapa pun yang bisa push bisa mengatur
  apa yang dijalankan root di server. Harganya: perubahan compose harus dipasang manual.

## Uji pemahaman

1. Apa yang terjadi kalau dua deploy berjalan bersamaan tanpa `flock`?
2. Kenapa `pull` dipisah dari `up`?
3. Kunci CI bocor. Apa yang masih bisa dilakukan penyerang, dan apa yang tidak?
4. Kenapa tag image memakai SHA commit, bukan `latest`?
5. Kapan rollback otomatis justru tidak cukup? (Petunjuk: migrasi database.)
