import type { ProductDto } from '@toko/contracts';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, listen, sendChat, type ChatMessage } from '../shared/api.js';
import { CakeArt } from '../shared/CakeArt.js';
import { rupiah } from '../shared/format.js';
import { Icon } from '../shared/Icon.js';
import { RichText } from '../shared/RichText.js';
import { DraftCard } from './DraftCard.js';

type Product = Pick<ProductDto, 'id' | 'name' | 'priceRupiah' | 'kind' | 'leadDays'>;

const SUGGESTIONS = [
  'Brownies buat Sabtu masih ada?',
  'Nastar ready hari ini?',
  'DP-nya berapa?',
  'Pesan 2 bolu pandan untuk lusa',
];

const CATEGORIES = {
  all: 'Semua kue',
  ready: 'Siap hari ini',
  preorder: 'Pre-order',
} as const;
type Category = keyof typeof CATEGORIES;

export function BuyerPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [category, setCategory] = useState<Category>('all');
  const [streaming, setStreaming] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [orderVersion, setOrderVersion] = useState(0);
  const bottom = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const add = useCallback((message: ChatMessage) => {
    setMessages((current) =>
      current.some((m) => m.id === message.id) ? current : [...current, message],
    );
    if (message.role === 'system') setOrderVersion((v) => v + 1);
  }, []);

  const reload = useCallback(() => {
    void api.get<{ messages: ChatMessage[] }>('/api/chat').then((c) => {
      setMessages(c.messages);
      setOrderVersion((v) => v + 1);
    });
  }, []);

  useEffect(() => {
    reload();
    void api.get<Product[]>('/api/products').then(setProducts);
    return listen('/api/chat/events', add, reload);
  }, [add, reload]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, streaming]);

  async function submit(value: string) {
    const trimmed = value.trim();
    if (!trimmed || streaming !== null) return;
    setText('');
    setError(null);
    setStreaming('');
    try {
      await sendChat(trimmed, (chunk) => {
        if (chunk.type === 'delta') setStreaming((s) => (s ?? '') + chunk.text);
        if (chunk.type === 'error') setError(chunk.message);
        if (chunk.type === 'message') {
          if (chunk.message.role !== 'buyer') setStreaming(null);
          add(chunk.message);
        }
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Pesan gagal dikirim');
    } finally {
      setStreaming(null);
    }
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit(text);
  };

  /** Mengisi kotak chat (tanpa langsung mengirim), supaya pembeli bisa menambah tanggal/jumlah. */
  const draft = (value: string) => {
    setText(value);
    input.current?.focus();
  };

  const shown = products.filter((p) => category === 'all' || p.kind === category);
  const featured = products.find((p) => p.kind === 'preorder');

  return (
    <main className="buyer-page">
      <div className="shop">
        <section className="hero" aria-label="Penawaran">
          <div className="hero-text">
            <span className="hero-eyebrow">Pre-order minggu ini</span>
            <h1>Kue rumahan, dipanggang sesuai pesananmu</h1>
            <p>Tanya stok, cek kuota harian, lalu pesan langsung lewat chat.</p>
            <div className="hero-stats">
              <div>
                <strong>H-1</strong>
                <small>pesan paling cepat</small>
              </div>
              <div>
                <strong>50%</strong>
                <small>DP pre-order</small>
              </div>
              <div>
                <strong>Ambil</strong>
                <small>di toko</small>
              </div>
            </div>
          </div>
          <div className="hero-art">
            <CakeArt id={featured?.id ?? 'lapis-legit'} />
            {featured && (
              <span className="hero-price">
                {featured.name}
                <strong>{rupiah(featured.priceRupiah)}</strong>
              </span>
            )}
          </div>
        </section>

        <section className="categories" aria-label="Kategori">
          {(Object.keys(CATEGORIES) as Category[]).map((key) => (
            <button
              key={key}
              type="button"
              className={`category ${category === key ? 'on' : ''}`}
              aria-pressed={category === key}
              onClick={() => {
                setCategory(key);
              }}
            >
              {CATEGORIES[key]}
            </button>
          ))}
        </section>

        <div className="section-head">
          <h2>Produk kami</h2>
          <span className="muted">{shown.length} kue</span>
        </div>
        <section className="catalog" aria-label="Produk">
          {shown.map((p) => (
            <div key={p.id} className="product">
              <div className="product-media">
                <CakeArt id={p.id} />
                <span className={`kind-tag ${p.kind}`}>
                  {p.kind === 'preorder' ? `H-${String(p.leadDays ?? 1)}` : 'Ready'}
                </span>
              </div>
              <strong>{p.name}</strong>
              <div className="product-foot">
                <span className="price">{rupiah(p.priceRupiah)}</span>
                <button
                  type="button"
                  className="small"
                  aria-label={`Pesan ${p.name}`}
                  onClick={() => {
                    draft(`Aku mau pesan 1 ${p.name}`);
                  }}
                >
                  Pesan
                </button>
              </div>
              <small>
                {p.kind === 'preorder' ? `Pre-order H-${String(p.leadDays ?? 1)}` : 'Siap hari ini'}
              </small>
            </div>
          ))}
        </section>
      </div>

      <section className="chat" aria-label="Percakapan">
        <div className="chat-head">
          <span className="logo" aria-hidden="true">
            DM
          </span>
          <div>
            <strong>Asisten Dapur Manis</strong>
            <small>
              <span className="online" aria-hidden="true" /> Biasanya membalas langsung
            </small>
          </div>
        </div>
        <p className="notice">
          Ini demo. Jangan masukkan data pribadi asli. Pembayaran hanya simulasi.
        </p>
        <div className="thread" aria-live="polite">
          {messages.length === 0 && <p className="empty">Tanya apa saja soal kue kami.</p>}
          {messages.map((m) => (
            <div key={m.id} className={`bubble ${m.role}`}>
              {m.role === 'seller' && <span className="who">Penjual</span>}
              <RichText text={m.content} />
              {m.draftOrderId && <DraftCard orderId={m.draftOrderId} version={orderVersion} />}
            </div>
          ))}
          {streaming !== null && (
            <div className="bubble bot pending">
              {streaming ? <RichText text={streaming} /> : <p>Mengetik…</p>}
            </div>
          )}
          <div ref={bottom} />
        </div>
        {messages.length === 0 && (
          <div className="suggestions">
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" onClick={() => void submit(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <form className="composer" onSubmit={onSubmit}>
          <input
            ref={input}
            aria-label="Tulis pesan"
            value={text}
            maxLength={1000}
            placeholder="Tulis pesan…"
            onChange={(e) => {
              setText(e.target.value);
            }}
          />
          <button type="submit" className="send" disabled={streaming !== null || !text.trim()}>
            <Icon name="send" size={18} />
            Kirim
          </button>
        </form>
      </section>
    </main>
  );
}
