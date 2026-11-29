import { randomUUID } from 'node:crypto';
import { context, propagation, SpanKind, trace } from '@opentelemetry/api';
import { eventEnvelopeSchema, type EventEnvelope } from '@toko/contracts';
import {
  AckPolicy,
  jetstream,
  jetstreamManager,
  type ConsumerMessages,
  type JsMsg,
} from '@nats-io/jetstream';
import { connect } from '@nats-io/transport-node';
import type { Logger } from './logger.js';

export type EventHandler = (event: EventEnvelope) => Promise<void>;

export interface EventBus {
  publish(event: EventEnvelope): Promise<void>;
  /** Consumer tahan lama: pesan yang terbit saat service mati tetap diterima setelah hidup lagi. */
  subscribe(consumer: string, types: string[], handler: EventHandler): Promise<void>;
  deadLetters(consumer: string): Promise<number>;
  connected(): boolean;
  destroyStreams(): Promise<void>;
  close(): Promise<void>;
}

/** Menangkap trace yang sedang aktif, karena event sering baru dikirim belakangan (outbox). */
export function newEvent(type: string, data: unknown, now = new Date()): EventEnvelope {
  const carrier: Record<string, string> = {};
  propagation.inject(context.active(), carrier);
  return {
    id: randomUUID(),
    type,
    occurredAt: now.toISOString(),
    data,
    ...(carrier['traceparent'] ? { traceparent: carrier['traceparent'] } : {}),
  };
}

const tracer = trace.getTracer('toko-kue-events');

function withEventSpan(consumer: string, event: EventEnvelope, work: () => Promise<void>) {
  const parent = propagation.extract(
    context.active(),
    event.traceparent ? { traceparent: event.traceparent } : {},
  );
  return tracer.startActiveSpan(
    `consume ${event.type}`,
    { kind: SpanKind.CONSUMER, attributes: { 'messaging.consumer.group.name': consumer } },
    parent,
    async (span) => {
      try {
        await work();
      } finally {
        span.end();
      }
    },
  );
}

export async function connectBus(options: {
  url: string;
  logger: Logger;
  stream?: string;
  maxDeliveries?: number;
  retryDelayMs?: number;
}): Promise<EventBus> {
  const stream = options.stream ?? 'EVENTS';
  const dead = `${stream}_DEAD`;
  const maxDeliveries = options.maxDeliveries ?? 8;
  const retryDelayMs = options.retryDelayMs ?? 2000;

  const connection = await connect({ servers: options.url, maxReconnectAttempts: -1 });
  const manager = await jetstreamManager(connection);
  const client = jetstream(connection);
  await manager.streams.add({ name: stream, subjects: [`${stream}.>`], max_bytes: 64 << 20 });
  await manager.streams.add({ name: dead, subjects: [`${dead}.>`], max_bytes: 16 << 20 });

  const subscriptions: ConsumerMessages[] = [];
  let open = true;
  void (async () => {
    for await (const status of connection.status()) {
      if (status.type === 'disconnect') open = false;
      if (status.type === 'reconnect') open = true;
    }
  })();

  async function handle(consumer: string, message: JsMsg, handler: EventHandler): Promise<void> {
    try {
      const event = eventEnvelopeSchema.parse(message.json());
      await withEventSpan(consumer, event, () => handler(event));
      message.ack();
    } catch (error) {
      const attempt = message.info.deliveryCount;
      options.logger.warn({ err: error, consumer, attempt }, 'event handler failed');
      if (attempt < maxDeliveries) {
        message.nak(retryDelayMs * attempt);
        return;
      }
      // Pesan beracun disimpan untuk diperiksa, bukan diulang selamanya atau dibuang diam-diam.
      await client.publish(`${dead}.${consumer}`, message.data);
      message.term();
    }
  }

  return {
    async publish(event) {
      await client.publish(`${stream}.${event.type}`, JSON.stringify(event), { msgID: event.id });
    },

    async subscribe(consumer, types, handler) {
      await manager.consumers.add(stream, {
        durable_name: consumer,
        ack_policy: AckPolicy.Explicit,
        max_deliver: maxDeliveries,
        filter_subjects: types.map((type) => `${stream}.${type}`),
      });
      const messages = await (await client.consumers.get(stream, consumer)).consume();
      subscriptions.push(messages);
      void (async () => {
        for await (const message of messages) await handle(consumer, message, handler);
      })().catch((error: unknown) => {
        options.logger.error({ err: error, consumer }, 'consumer stopped');
      });
    },

    async deadLetters(consumer) {
      const info = await manager.streams.info(dead, { subjects_filter: `${dead}.${consumer}` });
      return info.state.subjects?.[`${dead}.${consumer}`] ?? 0;
    },

    connected: () => open && !connection.isClosed(),

    async destroyStreams() {
      await manager.streams.delete(stream);
      await manager.streams.delete(dead);
    },

    async close() {
      for (const messages of subscriptions) await messages.close();
      await connection.drain();
    },
  };
}
