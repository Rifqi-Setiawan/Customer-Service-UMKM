import type { ChatMessage, OrderDto } from '@toko/contracts';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: {
      // Wajib untuk perubahan data; gateway menolak tanpa header ini (perlindungan CSRF).
      'x-requested-with': 'toko-kue',
      ...(method === 'GET' ? {} : { 'content-type': 'application/json' }),
    },
    ...(method === 'GET' ? {} : { body: JSON.stringify(body ?? {}) }),
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      error?: { code: string; message: string };
    } | null;
    throw new ApiError(
      response.status,
      payload?.error?.code ?? 'ERROR',
      payload?.error?.message ?? 'Terjadi kesalahan',
    );
  }
  return (await response.json()) as T;
}

export const api = {
  get: <T>(url: string) => request<T>('GET', url),
  post: <T>(url: string, body?: unknown) => request<T>('POST', url, body),
  put: <T>(url: string, body?: unknown) => request<T>('PUT', url, body),
};

/** Membaca respons NDJSON baris demi baris saat datang. */
export async function readNdjson(
  response: Response,
  onLine: (line: unknown) => void,
): Promise<void> {
  if (!response.body) return;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) if (line.trim()) onLine(JSON.parse(line));
  }
  if (buffer.trim()) onLine(JSON.parse(buffer));
}

export async function sendChat(
  text: string,
  onChunk: (
    chunk:
      | { type: 'message'; message: ChatMessage }
      | { type: 'delta'; text: string }
      | { type: 'error'; message: string }
      | { type: 'done' },
  ) => void,
): Promise<void> {
  const response = await fetch('/api/chat/messages', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'x-requested-with': 'toko-kue', 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      error?: { message: string };
    } | null;
    throw new Error(payload?.error?.message ?? 'Pesan gagal dikirim');
  }
  await readNdjson(response, (line) => {
    onChunk(line as Parameters<typeof onChunk>[0]);
  });
}

/** Mendengarkan pesan baru dari server (Server-Sent Events); mengembalikan fungsi berhenti. */
export function listen(
  url: string,
  onMessage: (message: ChatMessage) => void,
  onOpen?: () => void,
): () => void {
  const source = new EventSource(url);
  // Setiap kali tersambung (termasuk sambung ulang), pemanggil bisa memuat ulang yang terlewat.
  source.onopen = () => onOpen?.();
  source.onmessage = (event: MessageEvent<string>) => {
    onMessage(JSON.parse(event.data) as ChatMessage);
  };
  return () => {
    source.close();
  };
}

export type { ChatMessage, OrderDto };
