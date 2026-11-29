import { newEvent, writeOutbox, type Pool } from '@toko/platform';
import type { OrderRepository } from '../application/ports/order-repository.js';
import type { Order, OrderItem, OrderStatus } from '../domain/order.js';

interface Row {
  id: string;
  code: string;
  buyer_id: string;
  buyer_name: string | null;
  status: OrderStatus;
  kind: Order['kind'];
  pickup_date: string;
  items: OrderItem[];
  total: number;
  created_at: Date;
  expires_at: Date | null;
  version: number;
  reserve_attempts: number;
}

// pickup_date dibaca sebagai teks supaya tidak tergeser zona waktu.
const COLUMNS = `id, code, buyer_id, buyer_name, status, kind, pickup_date::text AS pickup_date,
  items, total, created_at, expires_at, version, reserve_attempts`;

const toOrder = (row: Row): Order => ({
  id: row.id,
  code: row.code,
  buyerId: row.buyer_id,
  buyerName: row.buyer_name,
  status: row.status,
  kind: row.kind,
  pickupDate: row.pickup_date,
  items: row.items,
  total: row.total,
  createdAt: row.created_at,
  expiresAt: row.expires_at,
  version: row.version,
});

export function postgresOrderRepository(pool: Pool): OrderRepository {
  const select = async (tail: string, values: unknown[]): Promise<Row[]> =>
    (await pool.query<Row>(`SELECT ${COLUMNS} FROM orders ${tail}`, values)).rows;

  return {
    async nextCode() {
      const result = await pool.query<{ n: string }>("SELECT nextval('order_code') AS n");
      return `K${(result.rows[0]?.n ?? '0').padStart(4, '0')}`;
    },

    async insert(order, idempotencyKey) {
      const inserted = await pool.query(
        `INSERT INTO orders (id, code, buyer_id, buyer_name, status, kind, pickup_date, items,
           total, created_at, updated_at, expires_at, version, idempotency_key)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10,$11,$12,$13)
         ON CONFLICT (buyer_id, idempotency_key) DO NOTHING`,
        [
          order.id,
          order.code,
          order.buyerId,
          order.buyerName,
          order.status,
          order.kind,
          order.pickupDate,
          JSON.stringify(order.items),
          order.total,
          order.createdAt,
          order.expiresAt,
          order.version,
          idempotencyKey ?? null,
        ],
      );
      if (inserted.rowCount === 1) return order;
      const [existing] = await select('WHERE buyer_id = $1 AND idempotency_key = $2', [
        order.buyerId,
        idempotencyKey,
      ]);
      if (!existing) throw new Error('idempotent order disappeared');
      return toOrder(existing);
    },

    async find(id) {
      const [row] = await select('WHERE id = $1', [id]);
      return row && toOrder(row);
    },

    async save(order, events, now) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const updated = await client.query(
          `UPDATE orders SET status = $3, buyer_name = $4, expires_at = $5, updated_at = $6,
             version = version + 1
           WHERE id = $1 AND version = $2`,
          [order.id, order.version, order.status, order.buyerName, order.expiresAt, now],
        );
        if (updated.rowCount !== 1) {
          await client.query('ROLLBACK');
          return false;
        }
        await writeOutbox(
          client,
          events.map((event) => newEvent(event.type, event.data, now)),
        );
        await client.query('COMMIT');
        return true;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },

    listByBuyer: async (buyerId) =>
      (await select('WHERE buyer_id = $1 ORDER BY created_at DESC LIMIT 20', [buyerId])).map(
        toOrder,
      ),

    listRecent: async (buyerId) =>
      (
        await select('WHERE $1::text IS NULL OR buyer_id = $1 ORDER BY created_at DESC LIMIT 100', [
          buyerId ?? null,
        ])
      ).map(toOrder),

    findDue: async (now) =>
      (
        await select(`WHERE status IN ('draft', 'awaiting_payment') AND expires_at < $1 LIMIT 50`, [
          now,
        ])
      ).map(toOrder),

    findStuck: async (before) =>
      (await select(`WHERE status = 'reserving' AND updated_at <= $1 LIMIT 20`, [before])).map(
        (row) => ({ order: toOrder(row), attempts: row.reserve_attempts }),
      ),

    async purgeFinishedBefore(before) {
      const result = await pool.query(
        `DELETE FROM orders WHERE updated_at < $1
           AND status IN ('completed', 'rejected', 'expired', 'cancelled')`,
        [before],
      );
      return result.rowCount ?? 0;
    },

    async recordAttempt(id, now) {
      await pool.query(
        'UPDATE orders SET reserve_attempts = reserve_attempts + 1, updated_at = $2 WHERE id = $1',
        [id, now],
      );
    },
  };
}
