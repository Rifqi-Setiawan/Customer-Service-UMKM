import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createLogger } from '@toko/platform';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthService } from '../src/application/auth-service.js';
import { loadGatewayConfig } from '../src/config.js';
import { httpDependencyProbe } from '../src/infrastructure/http-dependency-probe.js';

const servers: Server[] = [];

/** Server HTTP sungguhan sebagai pengganti catalog. */
async function upstream(listener: RequestListener): Promise<string> {
  const server = createServer(listener);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

function answering(status: number): RequestListener {
  return (request, response) => {
    response.statusCode = request.url === '/health/live' ? status : 404;
    response.end();
  };
}

const required = {
  DATABASE_URL: 'postgres://u:p@localhost:5432/gateway',
  ORDER_URL: 'http://order:3000',
  CHAT_URL: 'http://chat:3000',
  INTERNAL_TOKEN: 'internal-token-for-tests',
  SESSION_SECRET: 's'.repeat(32),
};

/** Batas probe longgar secara bawaan: runner CI yang dingin bisa lambat di sambungan pertama. */
function gateway(catalogUrl: string, probeTimeoutMs = 3000) {
  const config = loadGatewayConfig({
    ...required,
    CATALOG_URL: catalogUrl,
    PROBE_TIMEOUT_MS: String(probeTimeoutMs),
  });
  return buildApp({
    config,
    logger: createLogger({ service: 'gateway', level: 'silent' }),
    auth: {} as AuthService,
    probes: [httpDependencyProbe('catalog', config.CATALOG_URL)],
  });
}

afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

describe('gateway readiness', () => {
  it('is ok when catalog answers', async () => {
    const res = await gateway(await upstream(answering(200))).inject('/health/ready');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok', checks: { catalog: 'up' } });
  });

  it('accepts a base URL with a trailing slash', async () => {
    const url = await upstream(answering(200));
    const res = await gateway(`${url}/`).inject('/health/ready');
    expect(res.statusCode).toBe(200);
  });

  it('is degraded when catalog answers with an error', async () => {
    const res = await gateway(await upstream(answering(500))).inject('/health/ready');
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ status: 'degraded', checks: { catalog: 'down' } });
  });

  it('answers 503 quickly when catalog hangs', async () => {
    const url = await upstream(() => undefined);
    const started = Date.now();
    const res = await gateway(url, 100).inject('/health/ready');
    expect(res.statusCode).toBe(503);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('is degraded when nothing listens', async () => {
    const res = await gateway('http://127.0.0.1:1').inject('/health/ready');
    expect(res.statusCode).toBe(503);
  });

  it('stays alive while catalog is down', async () => {
    const res = await gateway('http://127.0.0.1:1').inject('/health/live');
    expect(res.statusCode).toBe(200);
  });
});

describe('gateway config', () => {
  it('requires CATALOG_URL', () => {
    expect(() => loadGatewayConfig({ ...required })).toThrow(/CATALOG_URL/);
  });

  it('rejects a CATALOG_URL that is not http', () => {
    expect(() => loadGatewayConfig({ ...required, CATALOG_URL: 'catalog:3000' })).toThrow(
      /CATALOG_URL/,
    );
  });
});
