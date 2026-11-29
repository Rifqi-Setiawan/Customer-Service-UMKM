// Cermin dari migrations/*.sql untuk query bertipe. Sumber kebenaran tetap berkas SQL.
import {
  boolean,
  date,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import type { OrderLine } from '../../domain/product.js';

export const products = pgTable('products', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  priceRupiah: integer('price_rupiah').notNull(),
  kind: text('kind', { enum: ['ready', 'preorder'] }).notNull(),
  leadDays: integer('lead_days').notNull(),
  dailyCapacity: integer('daily_capacity').notNull(),
  active: boolean('active').notNull(),
  stockOnHand: integer('stock_on_hand').notNull().default(0),
  stockReserved: integer('stock_reserved').notNull().default(0),
});

export const dailyCapacity = pgTable(
  'daily_capacity',
  {
    productId: text('product_id').notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    capacity: integer('capacity').notNull(),
    reserved: integer('reserved').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.productId, table.date] })],
);

export const reservations = pgTable('reservations', {
  orderId: uuid('order_id').primaryKey(),
  status: text('status', { enum: ['held', 'released', 'committed'] }).notNull(),
  pickupDate: date('pickup_date', { mode: 'string' }),
  fingerprint: text('fingerprint'),
  items: jsonb('items').$type<OrderLine[]>().notNull(),
});
