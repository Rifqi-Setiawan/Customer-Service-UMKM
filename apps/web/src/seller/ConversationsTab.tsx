import type { Conversation } from '@toko/contracts';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, listen, type ChatMessage } from '../shared/api.js';
import { RichText } from '../shared/RichText.js';

type Row = Conversation & { lastMessage: string | null };

export function ConversationsTab() {
  const [rows, setRows] = useState<Row[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');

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
  return (
    <section className="conversations">
      <ul className="list">
        {rows.length === 0 && <li className="empty">Belum ada chat.</li>}
        {rows.map((r) => (
          <li key={r.id}>
            <button
              className={`conversation ${r.id === open ? 'active' : ''}`}
              onClick={() => {
                setOpen(r.id);
              }}
            >
              {r.mode === 'human' && <span className="pill attention">Perlu dibalas</span>}
              <span>{r.lastMessage ?? '(kosong)'}</span>
            </button>
          </li>
        ))}
      </ul>
      {current && (
        <div className="thread-panel">
          <div className="thread">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`bubble ${m.role === 'buyer' ? 'bot' : m.role === 'seller' ? 'buyer' : m.role}`}
              >
                <span className="who">{m.role}</span>
                <RichText text={m.content} />
              </div>
            ))}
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
            <button type="submit">Kirim</button>
          </form>
          {current.mode === 'human' && (
            <button
              className="ghost"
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
      )}
    </section>
  );
}
