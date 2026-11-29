// Uji beban sederhana ke gateway. Pakai: node scripts/load-test.mjs http://127.0.0.1:3181
import autocannon from 'autocannon';

const base = process.argv[2] ?? 'http://127.0.0.1:3181';
const date = new Date(Date.now() + (7 * 24 + 7) * 3_600_000).toISOString().slice(0, 10);
const scenarios = [
  { name: 'daftar produk', path: '/api/products' },
  { name: 'ketersediaan tanggal', path: `/api/availability?date=${date}` },
];

for (const { name, path } of scenarios) {
  const result = await autocannon({ url: base + path, connections: 20, duration: 20 });
  console.log(
    `| ${name} | ${String(Math.round(result.requests.average))} | ${String(result.latency.p50)} | ` +
      `${String(result.latency.p97_5)} | ${String(result.latency.p99)} | ${String(result.errors + result.non2xx)} |`,
  );
}
