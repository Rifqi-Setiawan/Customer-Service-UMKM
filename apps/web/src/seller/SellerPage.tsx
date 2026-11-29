import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../shared/api.js';
import { ConversationsTab } from './ConversationsTab.js';
import { OrdersTab } from './OrdersTab.js';
import { ProductsTab } from './ProductsTab.js';

type Role = 'owner' | 'demo';
const TABS = { orders: 'Pesanan', chats: 'Chat', products: 'Produk' } as const;

export function SellerPage() {
  const [role, setRole] = useState<Role | null | undefined>(undefined);
  const [tab, setTab] = useState<keyof typeof TABS>('orders');

  useEffect(() => {
    api
      .get<{ role: Role }>('/api/seller/me')
      .then((me) => {
        setRole(me.role);
      })
      .catch(() => {
        setRole(null);
      });
  }, []);

  if (role === undefined) return <main className="seller">Memuat…</main>;
  if (role === null) return <Login onDone={setRole} />;

  return (
    <main className="seller">
      {role === 'demo' && (
        <p className="notice">
          Mode demo: kamu hanya melihat pesanan dan chat dari browser ini, dan tidak bisa mengubah
          produk. Buat pesanan lewat halaman pembeli dulu.
        </p>
      )}
      <div className="tabs" role="tablist">
        {Object.entries(TABS).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            className={tab === key ? 'active' : ''}
            onClick={() => {
              setTab(key as keyof typeof TABS);
            }}
          >
            {label}
          </button>
        ))}
        <button
          className="ghost"
          onClick={() => {
            void api.post('/api/seller/logout').then(() => {
              setRole(null);
            });
          }}
        >
          Keluar
        </button>
      </div>
      {tab === 'orders' && <OrdersTab />}
      {tab === 'chats' && <ConversationsTab />}
      {tab === 'products' && <ProductsTab canEdit={role === 'owner'} />}
    </main>
  );
}

function Login({ onDone }: { onDone: (role: Role) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function login(event: FormEvent) {
    event.preventDefault();
    try {
      await api.post('/api/seller/login', { username, password });
      onDone('owner');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Gagal masuk');
    }
  }

  return (
    <main className="seller login">
      <h1>Dashboard penjual</h1>
      <button
        type="button"
        onClick={() => {
          void api.post('/api/seller/demo').then(() => {
            onDone('demo');
          });
        }}
      >
        Coba sebagai penjual demo
      </button>
      <form onSubmit={(e) => void login(e)}>
        <p>Atau masuk sebagai pemilik:</p>
        <input
          aria-label="Username"
          placeholder="Username"
          autoComplete="username"
          value={username}
          onChange={(e) => {
            setUsername(e.target.value);
          }}
        />
        <input
          aria-label="Kata sandi"
          placeholder="Kata sandi"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
          }}
        />
        <button type="submit" className="ghost">
          Masuk
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
    </main>
  );
}
