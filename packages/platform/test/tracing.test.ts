import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { trace } from '@opentelemetry/api';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectBus, createLogger, newEvent, type EventBus } from '../src/index.js';

const exporter = new InMemorySpanExporter();
const sdk = new NodeSDK({ spanProcessors: [new SimpleSpanProcessor({ exporter })] });
let bus: EventBus;

beforeAll(async () => {
  sdk.start();
  bus = await connectBus({
    url: process.env['TEST_NATS_URL'] ?? 'nats://127.0.0.1:54222',
    logger: createLogger({ service: 't', level: 'silent' }),
    stream: `TR${randomUUID().slice(0, 8)}`,
  });
});
afterAll(async () => {
  await bus.destroyStreams();
  await bus.close();
  await sdk.shutdown();
});

describe('tracing across events', () => {
  it('continues the producer’s trace in the consumer', async () => {
    let consumerTrace: string | undefined;
    await bus.subscribe('traced', ['thing.traced'], () => {
      consumerTrace = trace.getActiveSpan()?.spanContext().traceId;
      return Promise.resolve();
    });
    const tracer = trace.getTracer('test');
    const producerTrace = await tracer.startActiveSpan('request', async (span) => {
      // Event dibuat di dalam request (lewat outbox), dikirim belakangan di luar request.
      const event = newEvent('thing.traced', {});
      span.end();
      await sleep(10);
      await bus.publish(event);
      return span.spanContext().traceId;
    });
    for (let i = 0; i < 100 && !consumerTrace; i += 1) await sleep(20);
    expect(consumerTrace).toBe(producerTrace);
  });

  it('adds the trace id to log lines', () => {
    const lines: string[] = [];
    const log = createLogger({
      service: 't',
      level: 'info',
      destination: { write: (l) => void lines.push(l) },
    });
    const traceId = trace.getTracer('test').startActiveSpan('x', (span) => {
      log.info('inside');
      span.end();
      return span.spanContext().traceId;
    });
    expect(lines[0]).toContain(`"trace_id":"${traceId}"`);
  });
});
