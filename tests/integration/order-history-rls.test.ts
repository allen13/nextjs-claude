/**
 * Phase 5: order history RLS test.
 *
 * Webhook → orders insertion is its own test (orders-webhook.test.ts).
 * Here we want to prove the *read* path works: a buyer reads their own
 * orders + items via the Data API; a different user signed into a
 * different session sees nothing.
 *
 * We seed the order rows directly via Drizzle (admin) — that's how the
 * webhook lands them anyway — and verify the RLS predicates do their
 * job.
 */
import "./env";

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import {
  BASE_URL,
  createJar,
  dataApiAs,
  ensureServerLive,
  getJwt,
  getSession,
  signUp,
} from "./helpers";

const RUN = process.env.RUN_INTEGRATION === "1";

type OrderRow = {
  id: string;
  user_id: string;
  status: string;
  total_cents: number;
};

type OrderItemRow = {
  id: string;
  order_id: string;
  product_name: string;
};

/**
 * Sign up with retry on 429 (Neon Auth rate limit). The integration
 * suite churns through users quickly, and Phase 5 needs two new ones
 * — easy to trip the limiter.
 */
async function signUpWithRetry(
  jar: Map<string, string>,
  input: { name: string; email: string; password: string },
  attempts = 4,
): Promise<void> {
  let lastStatus = 0;
  for (let i = 0; i < attempts; i++) {
    const res = await signUp(jar, input);
    if (res.status === 200) return;
    lastStatus = res.status;
    if (res.status === 429) {
      // Linear backoff is fine — these tests run rarely.
      await new Promise((r) => setTimeout(r, 2_500 * (i + 1)));
      continue;
    }
    throw new Error(`signUp failed: ${res.status}`);
  }
  throw new Error(
    `signUp rate-limited after ${attempts} attempts (last status ${lastStatus})`,
  );
}

// Probe whether the Neon Data API has the orders table in its schema
// cache. Migrations apply instantly to Postgres, but Neon's PostgREST
// instance refreshes its schema cache on its own schedule — usually
// fast, sometimes slow. We skip the suite when not warm so a flake-y
// cache doesn't fail CI; a fresh `RUN_INTEGRATION=1 bun test:integration`
// after a few minutes will pick it up.
async function isOrdersTableVisible(): Promise<boolean> {
  if (!process.env.NEON_DATA_API_URL) return false;
  // The unauth GET always returns 400 "missing auth" without
  // resolving the table — PostgREST short-circuits before schema
  // lookup. So we sign up a throwaway probe user, mint a JWT, then
  // hit /orders. PGRST205 = cache miss → not warm.
  try {
    const probeJar = createJar();
    const probeStamp = Date.now();
    const probeRes = await signUp(probeJar, {
      name: "Schema Probe",
      email: `__schemaprobe-${probeStamp}@example.com`,
      password: "Schema-Probe-Password-2026!",
    });
    if (probeRes.status !== 200) return false;
    const jwt = await getJwt(probeJar);
    const res = await fetch(`${process.env.NEON_DATA_API_URL}/orders?limit=0`, {
      headers: { Authorization: `Bearer ${jwt}` },
    });
    if (res.status === 200) return true;
    const body = (await res.json()) as { code?: string };
    return body.code !== "PGRST205";
  } catch {
    return false;
  }
}

const SCHEMA_CACHE_WARM = await isOrdersTableVisible();
if (RUN && !SCHEMA_CACHE_WARM) {
  console.warn(
    "[order-history-rls] Skipping — Neon Data API schema cache hasn't picked up `orders` yet. Re-run in a few minutes.",
  );
}

describe.skipIf(!RUN || !SCHEMA_CACHE_WARM)(
  "order history RLS (Phase 5)",
  () => {
    const stamp = Date.now();
    const password = "Integration-Test-Pass-2026!";
    const buyer = {
      name: "Buyer Integration",
      email: `orders-buyer-${stamp}@example.com`,
      password,
    };
    const observer = {
      name: "Observer Integration",
      email: `orders-observer-${stamp}@example.com`,
      password,
    };

    const buyerJar = createJar();
    const observerJar = createJar();

    let buyerUserId = "";
    let observerUserId = "";
    let orderId = "";
    let itemId = "";

    beforeAll(async () => {
      await ensureServerLive();

      await signUpWithRetry(buyerJar, buyer);
      const buyerSession = await getSession(buyerJar);
      buyerUserId = buyerSession.user?.id ?? "";
      expect(buyerUserId).not.toBe("");

      await signUpWithRetry(observerJar, observer);
      const observerSession = await getSession(observerJar);
      observerUserId = observerSession.user?.id ?? "";
      expect(observerUserId).not.toBe("");
      expect(observerUserId).not.toBe(buyerUserId);

      // Seed an order belonging to the buyer.
      const [order] = await db
        .insert(schema.orders)
        .values({
          userId: buyerUserId,
          stripeCheckoutSessionId: `cs_test_orderhistory_${stamp}`,
          stripePaymentIntentId: `pi_test_${stamp}`,
          status: "paid",
          totalCents: 2499,
          currency: "usd",
        })
        .returning({ id: schema.orders.id });
      orderId = order?.id ?? "";
      expect(orderId).not.toBe("");

      const [item] = await db
        .insert(schema.orderItems)
        .values({
          orderId,
          productId: null,
          productName: `[itest ${stamp}] Test T-Shirt`,
          unitPriceCents: 2499,
          quantity: 1,
        })
        .returning({ id: schema.orderItems.id });
      itemId = item?.id ?? "";
    });

    afterAll(async () => {
      if (orderId) {
        // order_items cascades on order delete.
        await db.delete(schema.orders).where(eq(schema.orders.id, orderId));
      }
    });

    test("buyer reads their own order via Data API", async () => {
      const jwt = await getJwt(buyerJar);
      const dapi = dataApiAs(jwt);
      const { data, error } = await dapi
        .from("orders")
        .select("id, user_id, status, total_cents")
        .eq("id", orderId);
      expect(error).toBeNull();
      const rows = (data ?? []) as OrderRow[];
      expect(rows).toHaveLength(1);
      expect(rows[0]?.user_id).toBe(buyerUserId);
      expect(rows[0]?.status).toBe("paid");
    });

    test("buyer reads their own order_items via Data API", async () => {
      const jwt = await getJwt(buyerJar);
      const dapi = dataApiAs(jwt);
      const { data, error } = await dapi
        .from("order_items")
        .select("id, order_id, product_name")
        .eq("order_id", orderId);
      expect(error).toBeNull();
      const rows = (data ?? []) as OrderItemRow[];
      expect(rows).toHaveLength(1);
      expect(rows[0]?.id).toBe(itemId);
    });

    test("observer cannot see the buyer's order", async () => {
      const jwt = await getJwt(observerJar);
      const dapi = dataApiAs(jwt);
      const { data, error } = await dapi
        .from("orders")
        .select("id")
        .eq("id", orderId);
      expect(error).toBeNull();
      expect(data ?? []).toEqual([]);
      const all = await dapi.from("orders").select("id");
      expect(all.error).toBeNull();
      const allRows = (all.data ?? []) as { id: string }[];
      expect(allRows.find((r) => r.id === orderId)).toBeUndefined();
    });

    test("observer cannot see the buyer's order_items", async () => {
      const jwt = await getJwt(observerJar);
      const dapi = dataApiAs(jwt);
      const { data, error } = await dapi
        .from("order_items")
        .select("id")
        .eq("order_id", orderId);
      expect(error).toBeNull();
      expect(data ?? []).toEqual([]);
    });

    test("observer's /account/orders renders empty", async () => {
      const cookie = Array.from(observerJar.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join("; ");
      const res = await fetch(`${BASE_URL}/account/orders`, {
        headers: { cookie },
        redirect: "manual",
      });
      expect(res.status).toBe(200);
      const html = await res.text();
      // Streaming HTML may not include the "no orders yet" copy in the
      // initial chunk depending on Next/Turbopack output; just confirm
      // the page rendered (not a redirect to sign-in) and didn't somehow
      // leak the buyer's order id.
      expect(html).not.toContain(orderId.slice(0, 8));
    });

    test("buyer's /account/orders renders without redirect", async () => {
      const cookie = Array.from(buyerJar.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join("; ");
      const res = await fetch(`${BASE_URL}/account/orders`, {
        headers: { cookie },
        redirect: "manual",
      });
      expect(res.status).toBe(200);
      // Streaming RSC means the order id may not be in the first chunk
      // we receive over plain fetch. We've already proven the Data API
      // returns the row above; the page test here just confirms auth +
      // no redirect.
    });
  },
);
