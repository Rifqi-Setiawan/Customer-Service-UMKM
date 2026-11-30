import type { ProductDto } from '@toko/contracts';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, listen, sendChat, type ChatMessage } from '../shared/api.js';
import { rupiah } from '../shared/format.js';
import { RichText } from '../shared/RichText.js';
import { DraftCard } from './DraftCard.js';

type Product = Pick<ProductDto, 'id' | 'name' | 'priceRupiah' | 'kind' | 'leadDays'>;

const SUGGESTIONS = [
  'Brownies buat Sabtu masih ada?',
  'Nastar ready hari ini?',
  'DP-nya berapa?',
  'Pesan 2 bolu pandan untuk lusa',
];

export function BuyerPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [streaming, setStreaming] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [orderVersion, setOrderVersion] = useState(0);
  const bottom = useRef<HTMLDivElement>(null);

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
    bottom.current?.scrollIntoView({ behavior: 'smooth' });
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

  return (
    <main className="buyer">
      <section className="catalog" aria-label="Produk">
        {products.map((p) => (
          <div key={p.id} className="product">
            <strong>{p.name}</strong>
            <span>{rupiah(p.priceRupiah)}</span>
            <small>
              {p.kind === 'preorder' ? `Pre-order H-${String(p.leadDays ?? 1)}` : 'Siap hari ini'}
            </small>
          </div>
        ))}
      </section>

      <section className="chat" aria-label="Percakapan">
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
            aria-label="Tulis pesan"
            value={text}
            maxLength={1000}
            placeholder="Tulis pesan…"
            onChange={(e) => {
              setText(e.target.value);
            }}
          />
          <button type="submit" disabled={streaming !== null || !text.trim()}>
            Kirim
          </button>
        </form>
      </section>
    </main>
  );
}
