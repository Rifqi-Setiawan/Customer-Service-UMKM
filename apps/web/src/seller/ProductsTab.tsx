import type { ProductDto } from '@toko/contracts';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../shared/api.js';
import { rupiah } from '../shared/format.js';

type Product = ProductDto & { stockOnHand: number; stockReserved: number };

export function ProductsTab({ canEdit }: { canEdit: boolean }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const load = useCallback(() => {
    void api.get<Product[]>('/api/seller/products').then(setProducts);
  }, []);
  useEffect(load, [load]);

  async function save(url: string, body: unknown) {
    setMessage(null);
    try {
      await api.put(url, body);
      setMessage('Tersimpan');
      load();
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : 'Gagal menyimpan');
    }
  }

  return (
    <section>
      {!canEdit && <p className="notice">Hanya pemilik yang bisa mengubah stok dan kapasitas.</p>}
      {message && <p role="status">{message}</p>}
      <ul className="list">
        {products.map((p) => (
          <li key={p.id} className="row">
            <div>
              <strong>{p.name}</strong> · {rupiah(p.priceRupiah)}
              <div className="meta">
                {p.kind === 'ready'
                  ? `Stok ${String(p.stockOnHand)}, dipesan ${String(p.stockReserved)}`
                  : `Pre-order H-${String(p.leadDays)}, kapasitas ${String(p.dailyCapacity)}/hari`}
              </div>
            </div>
            {canEdit && p.kind === 'ready' && (
              <form
                className="row-actions"
                onSubmit={(e) => {
                  e.preventDefault();
                  const value = Number(new FormData(e.currentTarget).get('onHand'));
                  void save(`/api/seller/products/${p.id}/stock`, { onHand: value });
                }}
              >
                <input
                  name="onHand"
                  type="number"
                  min={0}
                  defaultValue={p.stockOnHand}
                  aria-label={`Stok ${p.name}`}
                />
                <button type="submit">Simpan stok</button>
              </form>
            )}
            {canEdit && p.kind === 'preorder' && (
              <form
                className="row-actions"
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  void save(`/api/seller/products/${p.id}/capacity/${String(data.get('date'))}`, {
                    capacity: Number(data.get('capacity')),
                  });
                }}
              >
                <input name="date" type="date" required aria-label={`Tanggal ${p.name}`} />
                <input
                  name="capacity"
                  type="number"
                  min={0}
                  defaultValue={p.dailyCapacity}
                  aria-label={`Kapasitas ${p.name}`}
                />
                <button type="submit">Atur kuota</button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
