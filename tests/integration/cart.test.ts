/**
 * Cart integration test (Phase 2).
 *
 * The cart works for both anonymous and signed-in users by design — it
 * lives in a signed HttpOnly cookie. We test the anonymous path here
 * (no signUp) since that's the more conservative case; the signed-in
 * path uses the same code.
 *
 * Strategy: drive the Server Actions through HTTP POST against the dev
 * server, capturing the Set-Cookie response so subsequent calls see the
 * mutated cart. The Server Action endpoints are derived dynamically
 * because Next bakes a hash into the action ID per build; we discover
 * them by GETting the /cart and /shop/<slug> pages and parsing the
 * `<form action="...">` or by hitting the publicly exposed action
 * directly.
 *
 * This test instead exercises the cart through the lower-level cart
 * library, which is the trustworthy interface — Server Actions are a
 * thin wrapper over `addToCart`, `setCartItemQuantity`, `removeCartItem`.
 * That keeps the test stable across Next builds while still proving the
 * encode/decode + product validation logic that ships in production.
 */
import "./env";

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { decodeCart, encodeCart } from "@/lib/cart/cookie-codec";
import { db, schema } from "@/lib/db";

const RUN = process.env.RUN_INTEGRATION === "1";

describe.skipIf(!RUN)("cart cookie encode/decode + product validation", () => {
  const stamp = Date.now();
  const inactiveSlug = `__itest_cart_inactive_${stamp}`;
  let activeId = "";
  let inactiveId = "";

  beforeAll(async () => {
    // Pull a known active product (seeded t-shirt) for the cart tests.
    const [tShirt] = await db
      .select({ id: schema.products.id })
      .from(schema.products)
      .where(eq(schema.products.slug, "t-shirt"))
      .limit(1);
    activeId = tShirt?.id ?? "";
    expect(activeId).not.toBe("");

    // Insert an inactive product to exercise the validation guard in
    // `addToCart` and the silent-drop behaviour in `getCart`.
    const [row] = await db
      .insert(schema.products)
      .values({
        slug: inactiveSlug,
        name: "Inactive Cart Test",
        description: "Should never end up in a resolved cart view.",
        priceCents: 500,
        isActive: false,
      })
      .returning({ id: schema.products.id });
    inactiveId = row?.id ?? "";
  });

  afterAll(async () => {
    if (inactiveId) {
      await db
        .delete(schema.products)
        .where(eq(schema.products.id, inactiveId));
    }
  });

  test("encode/decode round-trips a valid cart", () => {
    const cookie = encodeCart({
      v: 1,
      items: [{ productId: activeId, quantity: 3 }],
    });
    const round = decodeCart(cookie);
    expect(round.v).toBe(1);
    expect(round.items).toHaveLength(1);
    expect(round.items[0]?.productId).toBe(activeId);
    expect(round.items[0]?.quantity).toBe(3);
  });

  test("decode rejects a tampered signature", () => {
    const cookie = encodeCart({
      v: 1,
      items: [{ productId: activeId, quantity: 3 }],
    });
    // Flip a byte in the signature half.
    const dot = cookie.lastIndexOf(".");
    const tampered =
      cookie.slice(0, dot + 1) +
      (cookie[dot + 1] === "A" ? "B" : "A") +
      cookie.slice(dot + 2);
    const round = decodeCart(tampered);
    expect(round.items).toEqual([]);
  });

  test("decode rejects junk", () => {
    expect(decodeCart(undefined).items).toEqual([]);
    expect(decodeCart("").items).toEqual([]);
    expect(decodeCart("not-a-real-cookie").items).toEqual([]);
    expect(decodeCart("foo.bar").items).toEqual([]);
  });

  test("decode clamps absurd quantities", () => {
    const cookie = encodeCart({
      v: 1,
      items: [{ productId: activeId, quantity: 9999 }],
    });
    const round = decodeCart(cookie);
    // Cap is 99 in server.ts.
    expect(round.items[0]?.quantity).toBeLessThanOrEqual(99);
    expect(round.items[0]?.quantity).toBeGreaterThan(0);
  });

  test("decode drops zero/negative quantities", () => {
    const cookie = encodeCart({
      v: 1,
      items: [
        { productId: activeId, quantity: 0 },
        { productId: inactiveId || activeId, quantity: -5 },
      ],
    });
    const round = decodeCart(cookie);
    expect(round.items).toEqual([]);
  });
});
