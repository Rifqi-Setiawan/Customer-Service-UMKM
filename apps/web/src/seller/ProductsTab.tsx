import type { ProductDto } from '@toko/contracts';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../shared/api.js';
import { CakeArt } from '../shared/CakeArt.js';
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
    <section className="products-page">
      {!canEdit && <p className="notice">Hanya pemilik yang bisa mengubah stok dan kapasitas.</p>}
      {message && (
        <p role="status" className="toast">
          {message}
        </p>
      )}
      <ul className="product-grid">
        {products.map((p) => {
          const free = Math.max(0, p.stockOnHand - p.stockReserved);
          const percent = p.stockOnHand > 0 ? Math.round((free / p.stockOnHand) * 100) : 0;
          return (
            <li key={p.id} className="card product-admin">
              <div className="product-media">
                <CakeArt id={p.id} />
                <span className="kind-tag">{p.kind === 'ready' ? 'Siap' : 'Pre-order'}</span>
              </div>
              <div className="product-info">
                <strong>{p.name}</strong>
                <span className="price">{rupiah(p.priceRupiah)}</span>
                {p.kind === 'ready' ? (
                  <>
                    <div className="meta">
                      Stok {p.stockOnHand}, dipesan {p.stockReserved}
                    </div>
                    <div
                      className={`bar ${percent < 25 ? 'low' : ''}`}
                      role="meter"
                      aria-label={`Sisa stok ${p.name}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={percent}
                    >
                      <span style={{ width: `${String(percent)}%` }} />
                    </div>
                  </>
                ) : (
                  <div className="meta">
                    Pre-order H-{p.leadDays} · kapasitas {p.dailyCapacity}/hari
                  </div>
                )}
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
                  <button type="submit" className="small">
                    Simpan stok
                  </button>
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
                  <button type="submit" className="small">
                    Atur kuota
                  </button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
