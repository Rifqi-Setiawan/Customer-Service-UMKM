import { randomUUID } from 'node:crypto';
import type { ErrorBody } from '@toko/contracts';
import Fastify, {
  type FastifyBaseLogger,
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from 'fastify';
import { ZodError } from 'zod';
import { AppError } from './app-error.js';
import type { Logger } from './logger.js';

const REQUEST_ID_HEADER = 'x-request-id';
const SAFE_REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

/** ID dari klien dipakai hanya bila aman, supaya tidak bisa menyuntikkan isi ke log. */
function requestIdFrom(header: string | string[] | undefined): string {
  return typeof header === 'string' && SAFE_REQUEST_ID.test(header) ? header : randomUUID();
}

function sendError(
  request: FastifyRequest,
  reply: FastifyReply,
  status: number,
  code: string,
  message: string,
): FastifyReply {
  const body: ErrorBody = { error: { code, message, requestId: request.id } };
  return reply.status(status).send(body);
}

function clientErrorStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('statusCode' in error)) return undefined;
  const status = error.statusCode;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : undefined;
}

export function createHttpServer(options: {
  logger: Logger;
  /** Menerjemahkan error milik service (mis. error domain) menjadi error HTTP. */
  mapError?: (error: unknown) => AppError | undefined;
  /** Alamat proxy tepercaya (format proxy-addr), supaya IP pengunjung dibaca dari X-Forwarded-For. */
  trustedProxies?: string;
  /** Dicoba sebelum menjawab 404, mis. untuk aplikasi satu halaman. undefined = tetap 404. */
  notFoundFallback?: (request: FastifyRequest, reply: FastifyReply) => FastifyReply | undefined;
}): FastifyInstance {
  // Diturunkan ke tipe dasar supaya service tidak terikat pada generik logger Pino.
  const loggerInstance: FastifyBaseLogger = options.logger;
  const app: FastifyInstance = Fastify({
    loggerInstance,
    genReqId: (request) => requestIdFrom(request.headers[REQUEST_ID_HEADER]),
    requestIdHeader: false,
    trustProxy: options.trustedProxies ?? false,
  });

  app.addHook('onRequest', (request, reply, done) => {
    void reply.header(REQUEST_ID_HEADER, request.id);
    done();
  });

  // close() hanya memutus sambungan yang SAAT ITU menganggur. Sambungan yang baru menganggur
  // setelah membalas request terakhir harus diminta tutup, kalau tidak shutdown menggantung.
  let closing = false;
  app.addHook('preClose', (done) => {
    closing = true;
    done();
  });
  app.addHook('onSend', (_request, reply, payload, done) => {
    if (closing) void reply.header('connection', 'close');
    done(null, payload);
  });

  app.setErrorHandler((thrown, request, reply) => {
    const error = options.mapError?.(thrown) ?? thrown;
    if (error instanceof ZodError) {
      const fields = [...new Set(error.issues.map((i) => i.path.join('.') || '(root)'))];
      return sendError(request, reply, 400, 'BAD_REQUEST', `Invalid: ${fields.join(', ')}`);
    }
    if (error instanceof AppError) {
      return sendError(request, reply, error.status, error.code, error.message);
    }
    const status = clientErrorStatus(error);
    if (status !== undefined) {
      return sendError(request, reply, status, 'BAD_REQUEST', 'The request is invalid');
    }
    request.log.error({ err: error }, 'unhandled error');
    return sendError(request, reply, 500, 'INTERNAL', 'Something went wrong');
  });

  app.setNotFoundHandler(
    (request, reply) =>
      options.notFoundFallback?.(request, reply) ??
      sendError(request, reply, 404, 'NOT_FOUND', 'Route not found'),
  );

  return app;
}
