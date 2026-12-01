import type { Conversation } from '@toko/contracts';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, listen, type ChatMessage } from '../shared/api.js';
import { timeLabel } from '../shared/format.js';
import { Icon } from '../shared/Icon.js';
import { RichText } from '../shared/RichText.js';

type Row = Conversation & { lastMessage: string | null };

const WHO: Record<ChatMessage['role'], string> = {
  buyer: 'Pembeli',
  bot: 'Asisten',
  seller: 'Kamu',
  system: 'Sistem',
};

/** Nama pendek yang stabil untuk pembeli anonim, misalnya "Pembeli 3F2A" atau "WhatsApp 3F2A". */
const buyerLabel = (buyerId: string) =>
  `${buyerId.startsWith('wa-') ? 'WhatsApp' : 'Pembeli'} ${buyerId.slice(-4).toUpperCase()}`;

export function ConversationsTab() {
  const [rows, setRows] = useState<Row[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const bottom = useRef<HTMLDivElement>(null);

  const loadRows = useCallback(() => {
    void api.get<Row[]>('/api/seller/conversations').then(setRows);
  }, []);

  useEffect(() => {
    loadRows();
    return listen('/api/seller/events', (message) => {
      loadRows();
      setMessages((current) =>
        current.length > 0 &&
        current[0]?.conversationId === message.conversationId &&
        !current.some((m) => m.id === message.id)
          ? [...current, message]
          : current,
      );
    });
  }, [loadRows]);

  useEffect(() => {
    if (open)
      void api.get<ChatMessage[]>(`/api/seller/conversations/${open}/messages`).then(setMessages);
  }, [open]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'nearest' });
  }, [messages]);

  async function reply(event: FormEvent) {
    event.preventDefault();
    if (!open || !text.trim()) return;
    const sent = await api.post<ChatMessage>(`/api/seller/conversations/${open}/messages`, {
      text,
    });
    setText('');
    setMessages((current) =>
      current.some((m) => m.id === sent.id) ? current : [...current, sent],
    );
    loadRows();
  }

  const current = rows.find((r) => r.id === open);
  const waiting = rows.filter((r) => r.mode === 'human').length;
  return (
    <section className="conversations">
      <div className="card inbox">
        <div className="card-head">
          <h2>Kotak masuk</h2>
          {waiting > 0 && <span className="pill attention">{String(waiting)} menunggu</span>}
        </div>
        <ul className="inbox-list">
          {rows.length === 0 && <li className="empty">Belum ada chat.</li>}
          {rows.map((r) => (
            <li key={r.id}>
              <button
                className={`conversation ${r.id === open ? 'active' : ''}`}
                onClick={() => {
                  setOpen(r.id);
                }}
              >
                <span className="avatar" aria-hidden="true">
                  {r.buyerId.slice(-2).toUpperCase()}
                </span>
                <span className="conv-text">
                  <span className="conv-top">
                    <strong>{buyerLabel(r.buyerId)}</strong>
                    <small>{timeLabel(r.updatedAt)}</small>
                  </span>
                  {r.mode === 'human' && <span className="pill attention">Perlu dibalas</span>}
                  <span className="conv-last">{r.lastMessage ?? '(kosong)'}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {current ? (
        <div className="card thread-panel">
          <div className="thread-head">
            <span className="avatar" aria-hidden="true">
              {current.buyerId.slice(-2).toUpperCase()}
            </span>
            <div>
              <strong>{buyerLabel(current.buyerId)}</strong>
              <small className="muted">
                {current.mode === 'human' ? 'Ditangani penjual' : 'Dijawab asisten AI'}
              </small>
            </div>
            {current.mode === 'human' && (
              <button
                className="ghost small"
                onClick={() => {
                  void api
                    .post(`/api/seller/conversations/${current.id}/mode`, { mode: 'bot' })
                    .then(loadRows);
                }}
              >
                Kembalikan ke bot
              </button>
            )}
          </div>
          <div className="thread">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`bubble ${m.role === 'buyer' ? 'bot' : m.role === 'seller' ? 'buyer' : m.role}`}
              >
                <span className="who">{WHO[m.role]}</span>
                <RichText text={m.content} />
              </div>
            ))}
            <div ref={bottom} />
          </div>
          <form className="composer" onSubmit={(e) => void reply(e)}>
            <input
              aria-label="Balasan penjual"
              value={text}
              placeholder="Balas sebagai penjual…"
              onChange={(e) => {
                setText(e.target.value);
              }}
            />
            <button type="submit" className="send">
              <Icon name="send" size={18} />
              Kirim
            </button>
          </form>
        </div>
      ) : (
        <div className="card thread-empty">
          <Icon name="chat" size={40} />
          <p>Pilih percakapan untuk membaca dan membalas.</p>
        </div>
      )}
    </section>
  );
}
