import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError, type OrderDto } from '../shared/api.js';
import { orderStatusLabel, rupiah, shortDate } from '../shared/format.js';
import { Icon, type IconName } from '../shared/Icon.js';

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

const PAID = new Set(['confirmed', 'in_production', 'ready', 'completed']);
const ACTIVE = new Set(['confirmed', 'in_production', 'ready']);
const CLOSED = new Set(['rejected', 'expired', 'cancelled']);

const FILTERS = {
  all: { label: 'Semua', test: () => true },
  active: { label: 'Perlu diproses', test: (o: OrderDto) => ACTIVE.has(o.status) },
  waiting: {
    label: 'Belum dibayar',
    test: (o: OrderDto) => o.status === 'draft' || o.status === 'awaiting_payment',
  },
  done: { label: 'Selesai', test: (o: OrderDto) => o.status === 'completed' },
  closed: { label: 'Batal', test: (o: OrderDto) => CLOSED.has(o.status) },
} as const;
type Filter = keyof typeof FILTERS;

/** Jumlah per hari selama 7 hari terakhir (berdasarkan waktu pesanan dibuat). */
function lastSevenDays(orders: OrderDto[], value: (o: OrderDto) => number): number[] {
  const days = Array.from({ length: 7 }, () => 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (const o of orders) {
    const created = new Date(o.createdAt);
    created.setHours(0, 0, 0, 0);
    const ago = Math.round((today.getTime() - created.getTime()) / 86_400_000);
    if (ago >= 0 && ago < 7) days[6 - ago] = (days[6 - ago] ?? 0) + value(o);
  }
  return days;
}

function Sparkline({ points }: { points: number[] }) {
  const max = Math.max(1, ...points);
  const step = 100 / (points.length - 1);
  const line = points.map((p, i) => `${String(i * step)},${String(36 - (p / max) * 30)}`).join(' ');
  return (
    <svg className="spark" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={`0,40 ${line} 100,40`} className="spark-fill" />
      <polyline points={line} className="spark-line" />
    </svg>
  );
}

function Metric(props: {
  icon: IconName;
  label: string;
  value: string;
  unit?: string;
  note: string;
  points: number[];
}) {
  return (
    <div className="metric">
      <div className="metric-head">
        <span className="metric-icon">
          <Icon name={props.icon} size={18} />
        </span>
        {props.label}
      </div>
      <div className="metric-body">
        <div>
          <strong className="metric-value">{props.value}</strong>
          {props.unit && <span className="metric-unit"> {props.unit}</span>}
          <p className="metric-note">{props.note}</p>
        </div>
        <Sparkline points={props.points} />
      </div>
    </div>
  );
}

export function OrdersTab() {
  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');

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

  const stats = useMemo(() => {
    const real = orders.filter((o) => o.status !== 'draft');
    const paid = orders.filter((o) => PAID.has(o.status));
    const active = orders.filter((o) => ACTIVE.has(o.status));
    return {
      count: real.length,
      countPoints: lastSevenDays(real, () => 1),
      revenue: paid.reduce((sum, o) => sum + o.total, 0),
      revenuePoints: lastSevenDays(paid, (o) => o.total),
      active: active.length,
      ready: active.filter((o) => o.status === 'ready').length,
      activePoints: lastSevenDays(active, () => 1),
    };
  }, [orders]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter(
      (o) =>
        FILTERS[filter].test(o) &&
        (!q ||
          o.code.toLowerCase().includes(q) ||
          (o.buyerName ?? '').toLowerCase().includes(q) ||
          o.items.some((i) => i.name.toLowerCase().includes(q))),
    );
  }, [orders, filter, query]);

  const pickups = useMemo(() => {
    const groups = new Map<string, OrderDto[]>();
    for (const o of [...orders]
      .filter((o) => ACTIVE.has(o.status))
      .sort((a, b) => a.pickupDate.localeCompare(b.pickupDate))) {
      groups.set(o.pickupDate, [...(groups.get(o.pickupDate) ?? []), o]);
    }
    return [...groups.entries()].slice(0, 5);
  }, [orders]);

  return (
    <div className="orders-page">
      <section className="metrics" aria-label="Ringkasan">
        <Metric
          icon="bag"
          label="Total pesanan"
          value={String(stats.count)}
          unit="pesanan"
          note="7 hari terakhir di grafik"
          points={stats.countPoints}
        />
        <Metric
          icon="money"
          label="Pendapatan"
          value={rupiah(stats.revenue)}
          note="dari pesanan yang sudah dibayar"
          points={stats.revenuePoints}
        />
        <Metric
          icon="clock"
          label="Perlu diproses"
          value={String(stats.active)}
          unit="pesanan"
          note={`${String(stats.ready)} siap diambil`}
          points={stats.activePoints}
        />
      </section>

      <div className="orders-grid">
        <section className="card table-card" aria-label="Daftar pesanan">
          <div className="card-head">
            <h2>Daftar pesanan</h2>
            <label className="search">
              <Icon name="search" size={16} />
              <input
                aria-label="Cari pesanan"
                placeholder="Cari kode, nama, kue…"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                }}
              />
            </label>
          </div>
          <div className="chips" role="group" aria-label="Saring status">
            {(Object.keys(FILTERS) as Filter[]).map((key) => (
              <button
                key={key}
                type="button"
                className={`chip ${filter === key ? 'on' : ''}`}
                aria-pressed={filter === key}
                onClick={() => {
                  setFilter(key);
                }}
              >
                {FILTERS[key].label}
                <span className="chip-count">{orders.filter(FILTERS[key].test).length}</span>
              </button>
            ))}
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {visible.length === 0 ? (
            <p className="empty">
              {orders.length === 0 ? 'Belum ada pesanan.' : 'Tidak ada pesanan yang cocok.'}
            </p>
          ) : (
            <table className="orders-table">
              <thead>
                <tr>
                  <th>Pesanan</th>
                  <th>Status</th>
                  <th>Ambil</th>
                  <th>Total</th>
                  <th>
                    <span className="sr-only">Aksi</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((o) => (
                  <tr key={o.id} className="row">
                    <td>
                      <div className="order-id">
                        <strong>#{o.code}</strong>
                        <span className="kind-tag">
                          {o.kind === 'preorder' ? 'Pre-order' : 'Siap'}
                        </span>
                      </div>
                      <div className="meta">
                        {o.buyerName ?? 'tanpa nama'} ·{' '}
                        {o.items.map((i) => `${String(i.quantity)}× ${i.name}`).join(', ')}
                      </div>
                    </td>
                    <td>
                      <span className={`pill ${o.status}`}>{orderStatusLabel(o.status)}</span>
                    </td>
                    <td className="nowrap">{shortDate(o.pickupDate)}</td>
                    <td className="nowrap num">{rupiah(o.total)}</td>
                    <td>
                      <div className="row-actions">
                        {actionsFor(o).map(([action, label]) => (
                          <button
                            key={action}
                            className={action === 'cancel_by_seller' ? 'ghost small' : 'small'}
                            onClick={() => void act(o, action)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <aside className="card schedule" aria-label="Jadwal ambil">
          <div className="card-head">
            <h2>Jadwal ambil</h2>
            <Icon name="calendar" size={18} />
          </div>
          {pickups.length === 0 && <p className="empty">Tidak ada pesanan aktif.</p>}
          <ol className="timeline">
            {pickups.map(([date, list]) => (
              <li key={date}>
                <span className="dot" aria-hidden="true" />
                <div>
                  <strong>{shortDate(date)}</strong>
                  <ul>
                    {list.map((o) => (
                      <li key={o.id}>
                        <span>
                          {o.buyerName ?? 'tanpa nama'} ·{' '}
                          {o.items.map((i) => `${String(i.quantity)}× ${i.name}`).join(', ')}
                        </span>
                        <span className={`pill ${o.status}`}>{orderStatusLabel(o.status)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </div>
  );
}
