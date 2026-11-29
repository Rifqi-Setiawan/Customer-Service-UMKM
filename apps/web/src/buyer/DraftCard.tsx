import { useEffect, useState } from 'react';
import { api, ApiError, type OrderDto } from '../shared/api.js';
import { dateLabel, orderStatusLabel, rupiah } from '../shared/format.js';

/** Kartu pesanan di dalam chat. Konfirmasi dan bayar memanggil order langsung, tanpa AI. */
export function DraftCard({ orderId, version }: { orderId: string; version: number }) {
  const [order, setOrder] = useState<OrderDto | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api
      .get<OrderDto>(`/api/orders/${orderId}`)
      .then(setOrder)
      .catch(() => {
        setError('Pesanan tidak bisa dimuat');
      });
  }, [orderId, version]);

  async function act(action: 'confirm' | 'pay' | 'cancel', body?: unknown) {
    setBusy(true);
    setError(null);
    try {
      setOrder(await api.post<OrderDto>(`/api/orders/${orderId}/${action}`, body));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Gagal, coba lagi');
    } finally {
      setBusy(false);
    }
  }

  if (!order) return error ? <p className="error">{error}</p> : null;
  return (
    <div className="order-card" data-status={order.status}>
      <div className="order-head">
        <strong>{order.code}</strong>
        <span className={`pill ${order.status}`}>{orderStatusLabel(order.status)}</span>
      </div>
      <ul>
        {order.items.map((i) => (
          <li key={i.productId}>
            {i.quantity}× {i.name} <span>{rupiah(i.unitPrice * i.quantity)}</span>
          </li>
        ))}
      </ul>
      <p className="meta">
        Ambil {dateLabel(order.pickupDate)} · Total {rupiah(order.total)}
        {order.kind === 'preorder' ? ` · DP ${rupiah(order.amountDue)}` : ''}
      </p>
      {order.status === 'draft' && (
        <form
          className="order-actions"
          onSubmit={(e) => {
            e.preventDefault();
            void act('confirm', { buyerName: name });
          }}
        >
          <input
            aria-label="Nama panggilan"
            placeholder="Nama panggilan"
            value={name}
            maxLength={40}
            required
            onChange={(e) => {
              setName(e.target.value);
            }}
          />
          <button type="submit" disabled={busy}>
            Konfirmasi
          </button>
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={() => void act('cancel')}
          >
            Batal
          </button>
        </form>
      )}
      {order.status === 'awaiting_payment' && (
        <div className="order-actions">
          <button type="button" disabled={busy} onClick={() => void act('pay')}>
            Bayar {rupiah(order.amountDue)} (simulasi)
          </button>
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={() => void act('cancel')}
          >
            Batal
          </button>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
