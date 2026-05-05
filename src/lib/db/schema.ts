import { sql } from "drizzle-orm";
import {
  anonymousRole,
  authenticatedRole,
  authUid,
  crudPolicy,
} from "drizzle-orm/neon";
import { boolean, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export { usersSync } from "drizzle-orm/neon";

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
