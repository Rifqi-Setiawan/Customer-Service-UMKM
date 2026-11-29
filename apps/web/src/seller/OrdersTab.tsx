import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type OrderDto } from '../shared/api.js';
import { dateLabel, orderStatusLabel, rupiah } from '../shared/format.js';

type Action = 'start_production' | 'mark_ready' | 'complete' | 'cancel_by_seller';

function actionsFor(order: OrderDto): [Action, string][] {
  const cancel: [Action, string] = ['cancel_by_seller', 'Batalkan'];
  switch (order.status) {
    case 'confirmed':
      return order.kind === 'preorder'
        ? [['start_production', 'Mulai produksi'], cancel]
        : [['mark_ready', 'Siap diambil'], cancel];
    case 'in_production':
      return [['mark_ready', 'Siap diambil'], cancel];
    case 'ready':
      return [['complete', 'Sudah diambil']];
    default:
      return [];
  }
}

export function OrdersTab() {
  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    void api.get<OrderDto[]>('/api/seller/orders').then(setOrders);
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, 10_000);
    return () => {
      clearInterval(timer);
    };
  }, [load]);

  async function act(order: OrderDto, action: Action) {
    setError(null);
    try {
      await api.post(`/api/seller/orders/${order.id}/action`, { action });
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Gagal');
    }
  }

  return (
    <section>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {orders.length === 0 && <p className="empty">Belum ada pesanan.</p>}
      <ul className="list">
        {orders.map((o) => (
          <li key={o.id} className="row">
            <div>
              <strong>{o.code}</strong> · {o.buyerName ?? 'tanpa nama'}
              <div className="meta">
                {o.items.map((i) => `${String(i.quantity)}× ${i.name}`).join(', ')} ·{' '}
                {rupiah(o.total)} · ambil {dateLabel(o.pickupDate)}
              </div>
            </div>
            <span className={`pill ${o.status}`}>{orderStatusLabel(o.status)}</span>
            <div className="row-actions">
              {actionsFor(o).map(([action, label]) => (
                <button
                  key={action}
                  className={action === 'cancel_by_seller' ? 'ghost' : ''}
                  onClick={() => void act(o, action)}
                >
                  {label}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
