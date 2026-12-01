import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../shared/api.js';
import { Icon, type IconName } from '../shared/Icon.js';
import { ConversationsTab } from './ConversationsTab.js';
import { OrdersTab } from './OrdersTab.js';
import { ProductsTab } from './ProductsTab.js';
import { WhatsAppTab } from './WhatsAppTab.js';

type Role = 'owner' | 'demo';
type Tab = 'orders' | 'chats' | 'products' | 'whatsapp';
const TABS: { key: Tab; label: string; icon: IconName; title: string }[] = [
  { key: 'orders', label: 'Pesanan', icon: 'orders', title: 'Pesanan' },
  { key: 'chats', label: 'Chat', icon: 'chat', title: 'Percakapan' },
  { key: 'products', label: 'Produk', icon: 'products', title: 'Produk & stok' },
  { key: 'whatsapp', label: 'WhatsApp', icon: 'whatsapp', title: 'WhatsApp' },
];

export function SellerPage() {
  const [role, setRole] = useState<Role | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>('orders');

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

  if (role === undefined) return <main className="seller-loading">Memuat…</main>;
  if (role === null) return <Login onDone={setRole} />;

  const current = TABS.find((t) => t.key === tab) ?? TABS[0];
  return (
    <div className="dash">
      <aside className="sidebar">
        <a href="/" className="brand">
          <span className="logo" aria-hidden="true">
            DM
          </span>
          <span className="brand-text">Dapur Manis</span>
        </a>
        <nav className="side-nav" role="tablist" aria-label="Menu penjual">
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              className={tab === t.key ? 'active' : ''}
              onClick={() => {
                setTab(t.key);
              }}
            >
              <Icon name={t.icon} />
              <span>{t.label}</span>
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <a href="/" className="side-link">
            <Icon name="store" />
            <span>Halaman pembeli</span>
          </a>
        </div>
      </aside>

      <div className="dash-main">
        <header className="dash-top">
          <h1>{current?.title}</h1>
          <span className={`role-chip ${role}`}>{role === 'owner' ? 'Pemilik' : 'Demo'}</span>
          <button
            className="ghost icon-btn"
            onClick={() => {
              void api.post('/api/seller/logout').then(() => {
                setRole(null);
              });
            }}
          >
            <Icon name="logout" size={18} />
            Keluar
          </button>
        </header>
        {role === 'demo' && (
          <p className="notice banner-notice">
            Mode demo: kamu hanya melihat pesanan dan chat dari browser ini, dan tidak bisa mengubah
            produk. Buat pesanan lewat halaman pembeli dulu.
          </p>
        )}
        <main className="dash-body">
          {tab === 'orders' && <OrdersTab />}
          {tab === 'chats' && <ConversationsTab />}
          {tab === 'products' && <ProductsTab canEdit={role === 'owner'} />}
          {tab === 'whatsapp' && <WhatsAppTab canManage={role === 'owner'} />}
        </main>
      </div>
    </div>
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
    <main className="login-page">
      <div className="login-card">
        <a href="/" className="brand">
          <span className="logo" aria-hidden="true">
            DM
          </span>
          Dapur Manis
        </a>
        <h1>Dashboard penjual</h1>
        <p className="muted">Kelola pesanan, chat pembeli, dan stok kue dari satu tempat.</p>
        <button
          type="button"
          className="wide"
          onClick={() => {
            void api.post('/api/seller/demo').then(() => {
              onDone('demo');
            });
          }}
        >
          Coba sebagai penjual demo
        </button>
        <div className="divider">
          <span>atau masuk sebagai pemilik</span>
        </div>
        <form onSubmit={(e) => void login(e)}>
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
          <button type="submit" className="ghost wide">
            Masuk
          </button>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </form>
      </div>
    </main>
  );
}
