import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { CatalogRejected, CatalogUnavailable } from '../src/application/ports/catalog-gateway.js';
import { httpCatalogGateway } from '../src/infrastructure/http-catalog-gateway.js';

const servers: Server[] = [];
async function gateway(listener: RequestListener) {
  const server = createServer(listener);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = String((server.address() as AddressInfo).port);
  return httpCatalogGateway({
    baseUrl: `http://127.0.0.1:${port}`,
    token: 'secret-token-123456',
    timeoutMs: 100,
  });
}
afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

const request = {
  orderId: '00000000-0000-4000-8000-000000000001',
  pickupDate: '2026-12-05',
  items: [{ productId: 'a', quantity: 1 }],
};
const json = (status: number, body: unknown): RequestListener => {
  return (_request, response) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(body));
  };
};

describe('httpCatalogGateway', () => {
  it('sends the internal token and reads the outcome', async () => {
    let seen: string | undefined;
    const catalog = await gateway((req, res) => {
      seen = req.headers['x-internal-token'] as string;
      json(200, { outcome: 'reserved' })(req, res);
    });
    await expect(catalog.reserve(request)).resolves.toBe('reserved');
    expect(seen).toBe('secret-token-123456');
  });

  it('retries a server error, then reports it as unavailable', async () => {
    let calls = 0;
    const catalog = await gateway((req, res) => {
      calls += 1;
      json(500, {})(req, res);
    });
    await expect(catalog.reserve(request)).rejects.toBeInstanceOf(CatalogUnavailable);
    expect(calls).toBe(3);
  });

  it('gives up quickly on a hanging catalog', async () => {
    const catalog = await gateway(() => undefined);
    const started = Date.now();
    await expect(catalog.reserve(request)).rejects.toBeInstanceOf(CatalogUnavailable);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('does not retry a rejection', async () => {
    let calls = 0;
    const catalog = await gateway((req, res) => {
      calls += 1;
      json(422, { error: { code: 'LEAD_TIME', message: 'H-2', requestId: 'r' } })(req, res);
    });
    await expect(catalog.reserve(request)).rejects.toMatchObject({ code: 'LEAD_TIME' });
    await expect(catalog.reserve(request)).rejects.toBeInstanceOf(CatalogRejected);
    expect(calls).toBe(2);
  });

  it('treats an answer outside the contract as unavailable', async () => {
    const catalog = await gateway(json(200, { outcome: 'maybe' }));
    await expect(catalog.reserve(request)).rejects.toBeInstanceOf(CatalogUnavailable);
  });
});
