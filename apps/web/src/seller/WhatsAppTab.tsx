import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../shared/api.js';
import { Icon } from '../shared/Icon.js';

interface Link {
  state: 'disconnected' | 'connecting' | 'qr' | 'connected' | 'logged_out';
  qr: string | null;
  account: string | null;
}

const LABEL: Record<Link['state'], string> = {
  disconnected: 'Belum tersambung',
  connecting: 'Menyambungkan…',
  qr: 'Menunggu pindai QR',
  connected: 'Tersambung',
  logged_out: 'Belum tertaut',
};

const STEPS = [
  'Buka WhatsApp di ponsel nomor toko.',
  'Ketuk ⋮ / Setelan → Perangkat tertaut → Tautkan perangkat.',
  'Arahkan kamera ke QR di sebelah ini.',
];

export function WhatsAppTab({ canManage }: { canManage: boolean }) {
  const [link, setLink] = useState<Link | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api
      .get<Link>('/api/seller/whatsapp')
      .then((next) => {
        setLink(next);
        setError(null);
      })
      .catch((e: unknown) => {
        setError(e instanceof ApiError ? e.message : 'Status WhatsApp tidak bisa dimuat');
      });
  }, []);

  useEffect(() => {
    if (!canManage) return;
    load();
    // QR berganti kira-kira tiap 20 detik; polling cepat selama proses menautkan.
    const timer = setInterval(load, link?.state === 'connected' ? 15_000 : 2_500);
    return () => {
      clearInterval(timer);
    };
  }, [canManage, load, link?.state]);

  async function act(action: 'connect' | 'logout') {
    setBusy(true);
    setError(null);
    try {
      setLink(await api.post<Link>(`/api/seller/whatsapp/${action}`));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Gagal, coba lagi');
    } finally {
      setBusy(false);
    }
  }

  if (!canManage) {
    return (
      <section className="card wa-card">
        <p className="notice">
          Hanya pemilik yang bisa menautkan nomor WhatsApp toko. Siapa pun yang memindai QR-nya akan
          menjadi nomor toko, jadi menu ini tidak dibuka untuk akun demo.
        </p>
      </section>
    );
  }

  const state = link?.state ?? 'connecting';
  return (
    <div className="wa-page">
      <section className="card wa-card">
        <div className="card-head">
          <h2>Nomor WhatsApp toko</h2>
          <span className={`pill wa-state-${state}`}>{LABEL[state]}</span>
        </div>

        {state === 'connected' ? (
          <div className="wa-connected">
            <span className="wa-badge">
              <Icon name="whatsapp" size={28} />
            </span>
            <div>
              <strong>Chatbot aktif di WhatsApp</strong>
              <p className="muted">
                Nomor {link?.account ?? 'toko'} sudah tertaut. Pesan dari pembeli dijawab asisten
                dan muncul di menu Chat dengan label WhatsApp.
              </p>
            </div>
          </div>
        ) : (
          <div className="wa-link">
            <div className="wa-qr">
              {state === 'qr' && link?.qr ? (
                <img src={link.qr} alt="Kode QR untuk menautkan WhatsApp" />
              ) : (
                <span className="muted">
                  {state === 'connecting' ? 'Menyiapkan QR…' : 'Tekan "Tampilkan QR" untuk mulai'}
                </span>
              )}
            </div>
            <ol className="wa-steps">
              {STEPS.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </div>
        )}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="row-actions wa-actions">
          {state === 'connected' ? (
            <button className="ghost" disabled={busy} onClick={() => void act('logout')}>
              Putuskan & tautkan nomor lain
            </button>
          ) : (
            <button disabled={busy || state === 'qr'} onClick={() => void act('connect')}>
              Tampilkan QR
            </button>
          )}
        </div>
      </section>

      <aside className="card wa-help">
        <h2>Cara pembeli memesan</h2>
        <ul>
          <li>Pembeli chat seperti biasa; asisten menjawab stok, harga, dan kuota.</li>
          <li>
            Saat draft dibuat, pembeli membalas <code>KONFIRMASI nama</code>, lalu{' '}
            <code>BAYAR</code> (simulasi) atau <code>BATAL</code>.
          </li>
          <li>Kalau kamu membalas dari menu Chat, balasan itu terkirim ke WhatsApp pembeli.</li>
        </ul>
        <p className="notice">
          Pakai nomor khusus toko. WhatsApp Web lewat Baileys tidak resmi, jadi ada risiko nomor
          dibatasi bila mengirim ke banyak orang asing.
        </p>
      </aside>
    </div>
  );
}
