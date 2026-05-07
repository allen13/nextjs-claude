import { sql } from "drizzle-orm";
import {
  anonymousRole,
  authenticatedRole,
  authUid,
  crudPolicy,
} from "drizzle-orm/neon";
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const notes = pgTable(
  "notes",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text().notNull().default(sql`(auth.user_id())`),
    title: text().notNull(),
    body: text().notNull().default(""),
    isPublished: boolean().notNull().default(false),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    crudPolicy({
      role: authenticatedRole,
      read: sql`${table.isPublished} OR ${authUid(table.userId)}`,
      modify: authUid(table.userId),
    }),
    crudPolicy({
      role: anonymousRole,
      read: sql`${table.isPublished}`,
      modify: false,
    }),
  ],
).enableRLS();

export const products = pgTable(
  "products",
  {
    id: uuid().primaryKey().defaultRandom(),
    slug: text().notNull().unique(),
    name: text().notNull(),
    description: text().notNull().default(""),
    imageUrl: text(),
    priceCents: integer().notNull(),
    currency: text().notNull().default("usd"),
    isActive: boolean().notNull().default(true),
    stripePriceId: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    crudPolicy({
      role: authenticatedRole,
      read: sql`${table.isActive}`,
      modify: false,
    }),
    crudPolicy({
      role: anonymousRole,
      read: sql`${table.isActive}`,
      modify: false,
    }),
  ],
).enableRLS();

export const usersMeta = pgTable(
  "users_meta",
  {
    userId: text().primaryKey(),
    stripeCustomerId: text().notNull().unique(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  // No RLS via crudPolicy — this table is admin-only (users can't
  // self-mutate their Stripe customer link). Reads happen via
  // service-role connection from the payments layer.
  () => [],
).enableRLS();

// ---------------------------------------------------------------------------
// Phase 4: orders, order_items, stripe_events, audit_log
// ---------------------------------------------------------------------------

export const orders = pgTable(
  "orders",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text().notNull(),
    stripeCheckoutSessionId: text().notNull().unique(),
    stripePaymentIntentId: text(),
    status: text().notNull().default("pending"), // pending|paid|failed|refunded
    totalCents: integer().notNull(),
    currency: text().notNull().default("usd"),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    crudPolicy({
      role: authenticatedRole,
      read: authUid(table.userId),
      // Orders are immutable from the user's perspective — only the
      // webhook (service-role) creates rows, and refunds happen via
      // the dashboard which fires another webhook.
      modify: false,
    }),
    crudPolicy({ role: anonymousRole, read: false, modify: false }),
  ],
).enableRLS();

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: uuid().references(() => products.id),
    productName: text().notNull(), // snapshot at purchase
    unitPriceCents: integer().notNull(), // snapshot
    quantity: integer().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    crudPolicy({
      role: authenticatedRole,
      // RLS via existence on parent order.
      read: sql`EXISTS (SELECT 1 FROM ${orders} WHERE ${orders.id} = ${table.orderId} AND ${authUid(orders.userId)})`,
      modify: false,
    }),
    crudPolicy({ role: anonymousRole, read: false, modify: false }),
  ],
).enableRLS();

export const stripeEvents = pgTable("stripe_events", {
  // Stripe event.id, primary-keyed for built-in dedup. The webhook
  // handler attempts an INSERT and short-circuits on conflict.
  id: text().primaryKey(),
  type: text().notNull(),
  processedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
// No RLS — the webhook is the only writer/reader, via service-role.

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text(), // nullable for system-driven events
    action: text().notNull(), // e.g. "order.created", "order.refunded"
    resourceType: text(),
    resourceId: text(),
    beforeState: jsonb(),
    afterState: jsonb(),
    metadata: jsonb(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    crudPolicy({
      role: authenticatedRole,
      read: authUid(table.userId),
      // Writes happen only via service-role from the webhook handler.
      modify: false,
    }),
    crudPolicy({ role: anonymousRole, read: false, modify: false }),
  ],
).enableRLS();
