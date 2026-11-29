import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { createLogger } from '@toko/platform';
import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthService } from '../src/application/auth-service.js';
import { loadGatewayConfig } from '../src/config.js';

let upstream: Server;
async function gatewayWithUpstream(behaviour: 'drop' | 'hold') {
  upstream = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(': connected\n\n');
    if (behaviour === 'drop') setTimeout(() => res.socket?.destroy(), 100);
  });
  await new Promise<void>((r) => upstream.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${String((upstream.address() as AddressInfo).port)}`;
  const app = buildApp({
    config: loadGatewayConfig({
      DATABASE_URL: 'postgres://u:p@localhost:5432/gateway',
      CATALOG_URL: base,
      ORDER_URL: base,
      CHAT_URL: base,
      INTERNAL_TOKEN: 'internal-token-for-tests',
      SESSION_SECRET: 's'.repeat(32),
    }),
    logger: createLogger({ service: 'gateway', level: 'silent' }),
    auth: {} as AuthService,
    probes: [],
  });
  return { app, address: await app.listen({ port: 0, host: '127.0.0.1' }) };
}
afterAll(() => {
  upstream.closeAllConnections();
  upstream.close();
});

describe('streamed proxies', () => {
  it('survive the upstream dropping mid-stream', async () => {
    const { app, address } = await gatewayWithUpstream('drop');
    const res = await fetch(`${address}/api/chat/events`);
    await res.text().catch(() => undefined);
    await sleep(100);
    expect((await fetch(`${address}/health/live`)).status).toBe(200);
    await app.close();
    upstream.closeAllConnections();
    upstream.close();
  });

  it('do not hold up shutdown', async () => {
    const { app, address } = await gatewayWithUpstream('hold');
    const res = await fetch(`${address}/api/chat/events`);
    expect(res.status).toBe(200);
    const started = Date.now();
    await app.close();
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
