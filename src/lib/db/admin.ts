import "server-only";

import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

/**
 * Service-role Drizzle client. Bypasses RLS — uses the admin
 * `DATABASE_URL` connection rather than a user JWT.
 *
 * **Only import this from `src/app/api/webhooks/`.** Webhooks have no
 * user JWT (Stripe doesn't send one); signature verification is the
 * auth boundary. Importing this from a user-facing route is a security
 * regression — RLS would no longer scope queries to the caller.
 *
 * The `db` export from `src/lib/db/index.ts` is the same connection
 * but reserved for server-side reads of public tables (Phase 0+ catalog
 * convention — see CLAUDE.md). The split is purely about intent: this
 * file's name + import path is the signal that the caller has accepted
 * "I'm bypassing RLS, my caller has another auth boundary".
 */

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

const sql = neon(process.env.DATABASE_URL);

export const dbAdmin = drizzle({ client: sql, schema, casing: "snake_case" });
export { schema };
