import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Logger } from '@toko/platform';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestWaWebVersion,
  useMultiFileAuthState,
  type WAVersion,
  type WAMessage,
  type WASocket,
} from 'baileys';
import QRCode from 'qrcode';
import type { Messenger } from '../application/ports.js';

export type ConnectionState = 'disconnected' | 'connecting' | 'qr' | 'connected' | 'logged_out';

export interface TransportStatus {
  state: ConnectionState;
  /** Gambar QR (data URL) selama menunggu dipindai. */
  qr: string | null;
  /** Nomor yang tertaut, disamarkan kecuali 4 digit terakhir. */
  account: string | null;
}

const PHONE_JID = /^(\d{8,15})(?::\d+)?@s\.whatsapp\.net$/;

function maskedAccount(id: string | undefined): string | null {
  const digits = id ? PHONE_JID.exec(id)?.[1] : undefined;
  return digits ? `••••${digits.slice(-4)}` : null;
}

/** Isi teks dari pesan, termasuk yang dibungkus pesan sementara (disappearing). */
function textOf(message: WAMessage): string | undefined {
  let content = message.message;
  for (let i = 0; i < 4 && content?.ephemeralMessage?.message; i += 1) {
    content = content.ephemeralMessage.message;
  }
  const text = content?.conversation ?? content?.extendedTextMessage?.text;
  return typeof text === 'string' && text.trim() && text.length <= 4000 ? text : undefined;
}

/**
 * Sesi WhatsApp Web lewat Baileys. Login dengan memindai QR, sesi disimpan di dir/auth sehingga
 * restart tidak perlu memindai ulang. Grup, status, dan pesan dari nomor sendiri diabaikan.
 */
export class BaileysTransport implements Messenger {
  private socket: WASocket | null = null;
  private state: ConnectionState = 'disconnected';
  private qr: string | null = null;
  private attempts = 0;
  private stopped = false;
  private reconnectTimer: NodeJS.Timeout | undefined;

  constructor(
    private readonly options: {
      dir: string;
      logger: Logger;
      onMessage: (chatId: string, text: string) => Promise<void>;
    },
  ) {}

  private get authDir(): string {
    return join(this.options.dir, 'auth');
  }

  status(): TransportStatus {
    return { state: this.state, qr: this.qr, account: maskedAccount(this.socket?.user?.id) };
  }

  connected(): boolean {
    return this.state === 'connected';
  }

  /** Menyambung lagi saat start bila sudah pernah tertaut. */
  async restore(): Promise<void> {
    if (existsSync(join(this.authDir, 'creds.json'))) await this.connect();
  }

  /**
   * WhatsApp menolak (405) versi WhatsApp Web yang dianggap usang, dan versi bawaan Baileys cepat
   * tertinggal. Versi terbaru diambil dari WhatsApp; bila gagal, pakai bawaan library.
   */
  private async latestVersion(): Promise<WAVersion | undefined> {
    try {
      const { version } = await fetchLatestWaWebVersion({ signal: AbortSignal.timeout(10_000) });
      return version;
    } catch (error) {
      this.options.logger.warn({ err: error }, 'could not fetch the WhatsApp Web version');
      return undefined;
    }
  }

  async connect(): Promise<void> {
    if (this.socket || this.state === 'connecting') return;
    clearTimeout(this.reconnectTimer);
    this.stopped = false;
    this.state = 'connecting';
    this.qr = null;
    let session: Awaited<ReturnType<typeof useMultiFileAuthState>>;
    let version: WAVersion | undefined;
    try {
      [session, version] = await Promise.all([
        useMultiFileAuthState(this.authDir),
        this.latestVersion(),
      ]);
    } catch (error) {
      this.state = 'disconnected';
      throw error;
    }
    const { state: auth, saveCreds } = session;
    const log = this.options.logger;
    const socket = makeWASocket({
      auth,
      ...(version ? { version } : {}),
      // Log Baileys bisa memuat isi pesan dan kunci sesi; jangan diteruskan.
      logger: log.child({ module: 'baileys' }, { level: 'silent' }),
      browser: Browsers.ubuntu('Dapur Manis'),
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      shouldIgnoreJid: (jid) =>
        jid.endsWith('@g.us') || jid.endsWith('@broadcast') || jid.endsWith('@newsletter'),
      markOnlineOnConnect: false,
      getMessage: () => Promise.resolve(undefined),
      connectTimeoutMs: 20_000,
      defaultQueryTimeoutMs: 15_000,
    });
    this.socket = socket;

    socket.ev.on('creds.update', () => {
      void saveCreds();
    });

    socket.ev.on('messages.upsert', ({ messages, type }) => {
      if (this.socket !== socket || type !== 'notify') return;
      for (const message of messages) {
        void this.receive(socket, message).catch((error: unknown) => {
          log.error({ err: error }, 'incoming whatsapp message failed');
        });
      }
    });

    socket.ev.on('connection.update', ({ connection, qr, lastDisconnect }) => {
      if (this.socket !== socket) return;
      if (qr) {
        this.state = 'qr';
        void QRCode.toDataURL(qr, { errorCorrectionLevel: 'M', margin: 2, width: 320 }).then(
          (image) => {
            if (this.socket === socket && this.state === 'qr') this.qr = image;
          },
        );
      }
      if (connection === 'open') {
        this.state = 'connected';
        this.qr = null;
        this.attempts = 0;
        log.info('whatsapp connected');
      }
      if (connection === 'close') {
        this.socket = null;
        this.qr = null;
        const status = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)
          ?.output?.statusCode;
        log.info({ status }, 'whatsapp connection closed');
        if (status === DisconnectReason.loggedOut) {
          this.state = 'logged_out';
          rmSync(this.authDir, { recursive: true, force: true });
          log.warn('whatsapp logged out; scan the QR again to relink');
          return;
        }
        this.state = 'disconnected';
        if (this.stopped) return;
        // QR yang kedaluwarsa tanpa dipindai juga menutup sambungan; jangan mengulang tanpa henti.
        const linked = existsSync(join(this.authDir, 'creds.json')) && Boolean(auth.creds.me);
        if (!linked && status !== DisconnectReason.restartRequired) return;
        const delay = Math.min(60_000, 1000 * 2 ** Math.min(this.attempts, 6));
        this.attempts += 1;
        this.reconnectTimer = setTimeout(() => {
          this.connect().catch((error: unknown) => {
            log.warn({ err: error }, 'whatsapp reconnect failed');
          });
        }, delay);
      }
    });
  }

  private async receive(socket: WASocket, message: WAMessage): Promise<void> {
    const key = message.key;
    if (key.fromMe || !key.remoteJid) return;
    let chatId = key.remoteJid;
    // Kontak sering datang sebagai LID; pakai nomor bila diketahui supaya satu orang tetap satu pembeli.
    if (chatId.endsWith('@lid')) {
      const alt = (key as { remoteJidAlt?: string | null }).remoteJidAlt;
      const phone =
        alt && PHONE_JID.test(alt)
          ? alt
          : await socket.signalRepository.lidMapping.getPNForLID(chatId).catch(() => null);
      if (phone && PHONE_JID.test(phone)) chatId = phone.replace(/:\d+@/, '@');
    } else if (!PHONE_JID.test(chatId)) {
      return;
    }
    const text = textOf(message);
    if (!text) return;
    await socket.readMessages([key]).catch(() => undefined);
    await this.options.onMessage(chatId, text);
  }

  async send(chatId: string, text: string): Promise<void> {
    const socket = this.socket;
    if (!socket || this.state !== 'connected') throw new Error('whatsapp not connected');
    await socket.sendPresenceUpdate('paused', chatId).catch(() => undefined);
    await socket.sendMessage(chatId, { text });
  }

  async typing(chatId: string): Promise<void> {
    await this.socket?.sendPresenceUpdate('composing', chatId);
  }

  /** Memutus dan menghapus sesi, supaya nomor lain bisa ditautkan dengan QR baru. */
  async logout(): Promise<void> {
    const socket = this.socket;
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    this.socket = null;
    this.qr = null;
    if (socket && this.state === 'connected') await socket.logout().catch(() => undefined);
    else void socket?.end(undefined);
    rmSync(this.authDir, { recursive: true, force: true });
    this.state = 'logged_out';
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    const socket = this.socket;
    this.socket = null;
    void socket?.end(undefined);
    this.state = 'disconnected';
  }
}
