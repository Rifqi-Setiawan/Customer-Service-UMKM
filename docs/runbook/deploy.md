# Runbook: deploy

## Alur normal

Push ke `main` → CI (`quality`, `secrets`, `images`) → `publish` → `deploy`.

## Pengaturan GitHub (sekali)

- Environment `production`, secrets: `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`,
  `DEPLOY_KNOWN_HOSTS`.
- Repository variables: `PUBLIC_URL` (mis. `https://<domain>`) dan `DEPLOY_ENABLED=true`.
- Jadikan package `toko-kue-gateway` dan `toko-kue-catalog` publik setelah publish pertama.

## Kode keluar deploy

| Kode | Arti                                        | Tindakan                        |
| ---- | ------------------------------------------- | ------------------------------- |
| 0    | Terpasang                                   | tidak ada                       |
| 2    | Argumen bukan SHA 40 karakter               | periksa cara pemanggilan        |
| 3    | Versi baru gagal, versi lama tetap melayani | baca log, perbaiki, push lagi   |
| 4    | Tidak ada versi sehat                       | periksa container sekarang juga |

Riwayat deploy dan keluaran Compose dicatat di `deploy.log` di folder aplikasi.

## Rollback manual

Jalankan wrapper deploy dengan SHA commit lama yang image-nya sudah terbit.

## Melihat keadaan

Di server, dari folder aplikasi:

```sh
export TAG=$(cat current-tag) IMAGE_PREFIX=ghcr.io/<owner>/toko-kue
docker compose -f compose.prod.yml ps
docker compose -f compose.prod.yml logs --tail 100
```

## Mematikan aplikasi

Dengan variabel di atas: `docker compose -f compose.prod.yml down`. Hanya proyek `toko-kue`
yang terpengaruh.
