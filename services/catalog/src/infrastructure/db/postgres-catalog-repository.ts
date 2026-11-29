import { newEvent, type Pool } from '@toko/platform';
import { and, asc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type {
  CatalogRepository,
  CatalogTransaction,
} from '../../application/ports/catalog-repository.js';
import type { Product } from '../../domain/product.js';
import { dailyCapacity, products, reservations } from './schema.js';

type Transaction = Parameters<Parameters<NodePgDatabase['transaction']>[0]>[0];

function transactionAdapter(tx: Transaction): CatalogTransaction {
  const capacityRow = (productId: string, date: string) =>
    and(eq(dailyCapacity.productId, productId), eq(dailyCapacity.date, date));

  return {
    findProducts: (ids) =>
      tx
        .select()
        .from(products)
        .where(inArray(products.id, [...ids])),

    async insertReservation(reservation) {
      const rows = await tx
        .insert(reservations)
        .values(reservation)
        .onConflictDoNothing()
        .returning({ orderId: reservations.orderId });
      return rows.length === 1;
    },

    async lockReservation(orderId) {
      const [row] = await tx
        .select()
        .from(reservations)
        .where(eq(reservations.orderId, orderId))
        .for('update');
      return row;
    },

    async setReservationStatus(orderId, status) {
      await tx.update(reservations).set({ status }).where(eq(reservations.orderId, orderId));
    },

    async holdStock(productId, quantity) {
      const rows = await tx
        .update(products)
        .set({ stockReserved: sql`${products.stockReserved} + ${quantity}` })
        .where(
          and(
            eq(products.id, productId),
            gte(sql`${products.stockOnHand} - ${products.stockReserved}`, quantity),
          ),
        )
        .returning({ id: products.id });
      return rows.length === 1;
    },

    async holdCapacity(productId, date, quantity) {
      await tx.execute(sql`
        INSERT INTO daily_capacity (product_id, date, capacity)
        SELECT id, ${date}::date, daily_capacity FROM products WHERE id = ${productId}
        ON CONFLICT DO NOTHING`);
      const rows = await tx
        .update(dailyCapacity)
        .set({ reserved: sql`${dailyCapacity.reserved} + ${quantity}` })
        .where(
          and(
            capacityRow(productId, date),
            gte(sql`${dailyCapacity.capacity} - ${dailyCapacity.reserved}`, quantity),
          ),
        )
        .returning({ productId: dailyCapacity.productId });
      return rows.length === 1;
    },

    async releaseStock(productId, quantity) {
      await tx
        .update(products)
        .set({ stockReserved: sql`${products.stockReserved} - ${quantity}` })
        .where(eq(products.id, productId));
    },

    async releaseCapacity(productId, date, quantity) {
      await tx
        .update(dailyCapacity)
        .set({ reserved: sql`${dailyCapacity.reserved} - ${quantity}` })
        .where(capacityRow(productId, date));
    },

    async consumeStock(productId, quantity) {
      await tx
        .update(products)
        .set({
          stockOnHand: sql`${products.stockOnHand} - ${quantity}`,
          stockReserved: sql`${products.stockReserved} - ${quantity}`,
        })
        .where(eq(products.id, productId));
    },
  };
}

/** Ditulis dalam transaksi yang sama dengan perubahan produknya (transactional outbox). */
async function productUpdated(tx: Transaction, product: Product): Promise<void> {
  const { id, name, description, priceRupiah, kind, leadDays, dailyCapacity, active } = product;
  const event = newEvent('product.updated', {
    ...{ id, name, description, priceRupiah, kind, leadDays, dailyCapacity, active },
  });
  await tx.execute(sql`INSERT INTO outbox (envelope) VALUES (${JSON.stringify(event)}::jsonb)`);
}

export function postgresCatalogRepository(pool: Pool): CatalogRepository {
  const db = drizzle(pool);

  return {
    transaction: (work) => db.transaction((tx) => work(transactionAdapter(tx))),

    listProducts: () => db.select().from(products).orderBy(asc(products.id)),

    async findProduct(id) {
      const [row] = await db.select().from(products).where(eq(products.id, id));
      return row;
    },

    async capacityOn(date) {
      const rows = await db.select().from(dailyCapacity).where(eq(dailyCapacity.date, date));
      return new Map(rows.map((r) => [r.productId, r]));
    },

    insertProduct(product) {
      return db.transaction(async (tx) => {
        const rows = await tx
          .insert(products)
          .values(product)
          .onConflictDoNothing()
          .returning({ id: products.id });
        if (rows.length !== 1) return false;
        await productUpdated(tx, product);
        return true;
      });
    },

    async updateProduct(product) {
      const { id, name, description, priceRupiah, leadDays, active } = product;
      await db.transaction(async (tx) => {
        await tx
          .update(products)
          .set({
            name,
            description,
            priceRupiah,
            leadDays,
            active,
            dailyCapacity: product.dailyCapacity,
          })
          .where(eq(products.id, id));
        await productUpdated(tx, product);
      });
    },

    async setStock(productId, onHand) {
      const rows = await db
        .update(products)
        .set({ stockOnHand: onHand })
        .where(and(eq(products.id, productId), lte(products.stockReserved, onHand)))
        .returning({ id: products.id });
      return rows.length === 1;
    },

    async setCapacity(productId, date, capacity) {
      const rows = await db
        .insert(dailyCapacity)
        .values({ productId, date, capacity })
        .onConflictDoUpdate({
          target: [dailyCapacity.productId, dailyCapacity.date],
          set: { capacity },
          setWhere: lte(dailyCapacity.reserved, capacity),
        })
        .returning({ productId: dailyCapacity.productId });
      return rows.length === 1;
    },
  };
}
