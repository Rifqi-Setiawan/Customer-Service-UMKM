import { expect, test, type Page } from '@playwright/test';

async function say(page: Page, text: string) {
  await page.getByLabel('Tulis pesan').fill(text);
  await page.getByRole('button', { name: 'Kirim' }).click();
}

async function openSeller(page: Page) {
  await page.goto('/penjual');
  await page.getByRole('button', { name: 'Coba sebagai penjual demo' }).click();
}

test('buyer orders through chat, pays, and the seller completes the order', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Bolu Pandan').first()).toBeVisible();

  await say(page, 'aku mau pesan bolu pandan 1');
  const card = page.locator('.order-card');
  await expect(card.getByText('Draft')).toBeVisible();
  await card.getByLabel('Nama panggilan').fill('Sari');
  await card.getByRole('button', { name: 'Konfirmasi' }).click();
  await expect(card.getByText('Menunggu pembayaran')).toBeVisible();
  await card.getByRole('button', { name: /Bayar/ }).click();
  await expect(card.getByText('Dibayar')).toBeVisible();

  await openSeller(page);
  const row = page.locator('.row', { hasText: 'Sari' });
  await row.getByRole('button', { name: 'Mulai produksi' }).click();
  await row.getByRole('button', { name: 'Siap diambil' }).click();
  await row.getByRole('button', { name: 'Sudah diambil' }).click();
  await expect(row.getByText('Selesai')).toBeVisible();

  await page.goto('/');
  await expect(page.getByText(/sudah diambil. Selamat menikmati/)).toBeVisible();
});

test('a complaint goes to the seller, who answers in the same chat', async ({ page }) => {
  await page.goto('/');
  await say(page, 'saya mau komplain, kuenya rusak');
  // Tunggu jawaban tersimpan (dan percakapan pindah ke penjual) sebelum pindah halaman.
  await expect(page.locator('.bubble.bot')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Kirim' })).toBeDisabled();
  await openSeller(page);
  await page.getByRole('tab', { name: 'Chat' }).click();
  await page.getByRole('button', { name: /Perlu dibalas/ }).click();
  await page.getByLabel('Balasan penjual').fill('Mohon maaf kak, kami ganti ya.');
  await page.getByRole('button', { name: 'Kirim' }).click();

  await page.goto('/');
  await expect(page.getByText('Mohon maaf kak, kami ganti ya.')).toBeVisible();
});

test('the demo seller cannot change products', async ({ page }) => {
  await openSeller(page);
  await page.getByRole('tab', { name: 'Produk' }).click();
  await expect(page.getByText('Hanya pemilik yang bisa mengubah')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Simpan stok' })).toHaveCount(0);
});
