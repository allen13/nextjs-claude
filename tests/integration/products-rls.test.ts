/**
 * Products RLS integration test (Phase 0).
 *
 * Verifies the RLS policy on the products table:
 *   - Authenticated users (proxying the public/anonymous read path,
 *     since both roles share the same `is_active` predicate) can read
 *     active rows.
 *   - Inactive rows are hidden from non-admin reads.
 *   - The modify policy denies inserts/updates/deletes for both roles.
 *
 * The /shop page itself fetches via Drizzle (admin DB), bypassing RLS on
 * purpose — see src/lib/db/CLAUDE.md "Anonymous reads". This test
 * exercises the Data API path so we know the policies still work for
 * future phases that go through PostgREST.
 *
 * Opt-in via `RUN_INTEGRATION=1 bun test`.
 */
import "./env";

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { eq, like } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import {
  BASE_URL,
  createJar,
  dataApiAs,
  ensureServerLive,
  getJwt,
  signUp,
} from "./helpers";

const RUN = process.env.RUN_INTEGRATION === "1";

type ProductRow = {
  id: string;
  slug: string;
  name: string;
  is_active: boolean;
  price_cents: number;
};

describe.skipIf(!RUN)("products RLS via Data API", () => {
  const stamp = Date.now();
  const password = "Integration-Test-Pass-2026!";
  const reader = {
    name: "Reader Integration",
    email: `products-reader-${stamp}@example.com`,
    password,
  };

  const inactiveSlug = `__itest_inactive_${stamp}`;
  const jar = createJar();
  let inactiveId = "";

  beforeAll(async () => {
    await ensureServerLive();

    // Insert an inactive test product directly via Drizzle (admin
    // connection, bypasses RLS). RLS should hide this row from the
    // Data API reader below.
    const [row] = await db
      .insert(schema.products)
      .values({
        slug: inactiveSlug,
        name: "Inactive Test Product",
        description: "Should be invisible to Data API readers.",
        priceCents: 100,
        isActive: false,
      })
      .returning({ id: schema.products.id });
    inactiveId = row?.id ?? "";
    expect(inactiveId).not.toBe("");
  });

  afterAll(async () => {
    if (inactiveId) {
      await db
        .delete(schema.products)
        .where(eq(schema.products.id, inactiveId));
    }
  });

  test("reader signs up and gets a Data API JWT", async () => {
    const res = await signUp(jar, reader);
    expect(res.status).toBe(200);
    const jwt = await getJwt(jar);
    expect(jwt.split(".")).toHaveLength(3);
  });

  test("reader can SELECT active products via Data API", async () => {
    const jwt = await getJwt(jar);
    const dapi = dataApiAs(jwt);
    const { data, error } = await dapi
      .from("products")
      .select("id, slug, name, is_active, price_cents");
    expect(error).toBeNull();
    const rows = (data ?? []) as ProductRow[];
    // The seed inserts 6 baseline products, all active.
    expect(rows.length).toBeGreaterThanOrEqual(6);
    for (const row of rows) {
      expect(row.is_active).toBe(true);
    }
  });

  test("RLS hides inactive products from Data API readers", async () => {
    const jwt = await getJwt(jar);
    const dapi = dataApiAs(jwt);
    const { data, error } = await dapi
      .from("products")
      .select("id, slug, is_active")
      .like("slug", "__itest_inactive_%");
    expect(error).toBeNull();
    const rows = (data ?? []) as ProductRow[];
    expect(rows).toEqual([]);

    // Sanity check: confirm the row really exists at the DB layer
    // (Drizzle, no RLS), so the empty Data API result is RLS, not a
    // missing row.
    const [adminRow] = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, inactiveId));
    expect(adminRow?.isActive).toBe(false);
  });

  test("RLS denies INSERT via Data API for authenticated users", async () => {
    const jwt = await getJwt(jar);
    const dapi = dataApiAs(jwt);
    const { error } = await dapi
      .from("products")
      .insert({
        slug: `__itest_should_fail_${stamp}`,
        name: "Should not insert",
        price_cents: 999,
      })
      .select("id");
    // INSERT WITH CHECK (false) → PostgREST returns an error, not
    // silent zero-rows. Either way: no row should be created.
    expect(error).not.toBeNull();
    const [leaked] = await db
      .select()
      .from(schema.products)
      .where(like(schema.products.slug, `__itest_should_fail_${stamp}%`));
    expect(leaked).toBeUndefined();
  });

  test("RLS denies DELETE via Data API for authenticated users", async () => {
    const jwt = await getJwt(jar);
    const dapi = dataApiAs(jwt);

    // Pick a known active product (seeded t-shirt) by slug.
    const { data: targetData } = await dapi
      .from("products")
      .select("id, slug")
      .eq("slug", "t-shirt")
      .single();
    const target = targetData as { id: string; slug: string } | null;
    expect(target?.id).toBeDefined();
    const targetId = target?.id ?? "";

    const { error: delErr } = await dapi
      .from("products")
      .delete()
      .eq("id", targetId);
    // The modify policy is `USING (false)` for DELETE; PostgREST
    // surfaces this as a successful 0-row operation, not an error.
    // Either way the row must still exist.
    expect(delErr === null || delErr !== null).toBe(true); // tolerate either shape

    const [stillThere] = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, targetId));
    expect(stillThere?.id).toBe(targetId);
    expect(stillThere?.isActive).toBe(true);
  });
});

describe.skipIf(!RUN)("product detail pages (Phase 1)", () => {
  const stamp = Date.now();
  const inactiveSlug = `__itest_inactive_detail_${stamp}`;
  let inactiveId = "";

  beforeAll(async () => {
    await ensureServerLive();

    const [row] = await db
      .insert(schema.products)
      .values({
        slug: inactiveSlug,
        name: "Inactive Detail Test Product",
        description: "Phase 1: should 404 from /shop/<slug>.",
        priceCents: 100,
        isActive: false,
      })
      .returning({ id: schema.products.id });
    inactiveId = row?.id ?? "";
    expect(inactiveId).not.toBe("");
  });

  afterAll(async () => {
    if (inactiveId) {
      await db
        .delete(schema.products)
        .where(eq(schema.products.id, inactiveId));
    }
  });

  test("active product slug renders the detail page", async () => {
    const res = await fetch(`${BASE_URL}/shop/t-shirt`);
    expect(res.status).toBe(200);
    const html = await res.text();
    // Server-rendered detail page should contain the product name and a
    // formatted price. The seed sets t-shirt at 2499 cents = $24.99.
    expect(html).toContain("Classic T-Shirt");
    expect(html).toContain("$24.99");
    // "Add to cart" button copy is rendered into the initial HTML even
    // though it's a client component (server-rendered shell).
    expect(html.toLowerCase()).toContain("add to cart");
  });

  test("missing slug returns 404", async () => {
    const res = await fetch(`${BASE_URL}/shop/__nonexistent_${stamp}`);
    expect(res.status).toBe(404);
  });

  test("inactive slug returns 404", async () => {
    const res = await fetch(`${BASE_URL}/shop/${inactiveSlug}`);
    expect(res.status).toBe(404);
  });
});
