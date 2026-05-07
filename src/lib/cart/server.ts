import "server-only";

import { inArray } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, schema } from "@/lib/db";
import {
  type CartCookie,
  type CartCookieItem,
  decodeCart,
  encodeCart,
  MAX_DISTINCT_ITEMS,
  MAX_QUANTITY_PER_ITEM,
} from "./cookie-codec";

export type { CartCookie, CartCookieItem } from "./cookie-codec";
export { decodeCart, encodeCart } from "./cookie-codec";

export type CartLine = {
  productId: string;
  slug: string;
  name: string;
  imageUrl: string | null;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
};

export type CartView = {
  items: CartLine[];
  subtotalCents: number;
  itemCount: number;
};

const COOKIE_NAME = "cart";

async function readCookie(): Promise<CartCookie> {
  const jar = await cookies();
  const raw = jar.get(COOKIE_NAME)?.value;
  return decodeCart(raw);
}

async function writeCookie(cart: CartCookie): Promise<void> {
  const jar = await cookies();
  if (cart.items.length === 0) {
    jar.set(COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
      maxAge: 0,
    });
    return;
  }
  jar.set(COOKIE_NAME, encodeCart(cart), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 30, // 30 days
  });
}

/**
 * Read the cart cookie and resolve its items against the products table,
 * recomputing all monetary values server-side. Inactive or missing
 * products are silently dropped.
 */
export async function getCart(): Promise<CartView> {
  const cart = await readCookie();
  if (cart.items.length === 0) {
    return { items: [], subtotalCents: 0, itemCount: 0 };
  }

  const ids = cart.items.map((i) => i.productId);
  const rows = await db
    .select({
      id: schema.products.id,
      slug: schema.products.slug,
      name: schema.products.name,
      imageUrl: schema.products.imageUrl,
      priceCents: schema.products.priceCents,
      isActive: schema.products.isActive,
    })
    .from(schema.products)
    .where(inArray(schema.products.id, ids));

  const byId = new Map(rows.filter((r) => r.isActive).map((r) => [r.id, r]));

  const lines: CartLine[] = [];
  let subtotal = 0;
  let count = 0;
  for (const item of cart.items) {
    const p = byId.get(item.productId);
    if (!p) continue;
    const lineTotal = p.priceCents * item.quantity;
    lines.push({
      productId: p.id,
      slug: p.slug,
      name: p.name,
      imageUrl: p.imageUrl,
      unitPriceCents: p.priceCents,
      quantity: item.quantity,
      lineTotalCents: lineTotal,
    });
    subtotal += lineTotal;
    count += item.quantity;
  }

  return { items: lines, subtotalCents: subtotal, itemCount: count };
}

async function mutateCart(
  fn: (items: CartCookieItem[]) => CartCookieItem[],
): Promise<void> {
  const cart = await readCookie();
  const next = fn(cart.items);
  const cleaned = next
    .filter((i) => i.quantity > 0)
    .map((i) => ({
      productId: i.productId,
      quantity: Math.min(MAX_QUANTITY_PER_ITEM, Math.floor(i.quantity)),
    }))
    .slice(0, MAX_DISTINCT_ITEMS);
  await writeCookie({ items: cleaned, v: 1 });
}

export async function addToCart(productId: string, qty = 1): Promise<void> {
  const [product] = await db
    .select({ id: schema.products.id, isActive: schema.products.isActive })
    .from(schema.products)
    .where(inArray(schema.products.id, [productId]))
    .limit(1);
  if (!product || !product.isActive) {
    throw new Error("Product not available");
  }

  await mutateCart((items) => {
    const existing = items.find((i) => i.productId === productId);
    if (existing) {
      existing.quantity += qty;
      return [...items];
    }
    return [...items, { productId, quantity: qty }];
  });
}

export async function setCartItemQuantity(
  productId: string,
  qty: number,
): Promise<void> {
  await mutateCart((items) => {
    if (qty <= 0) return items.filter((i) => i.productId !== productId);
    const existing = items.find((i) => i.productId === productId);
    if (existing) {
      existing.quantity = qty;
      return [...items];
    }
    return [...items, { productId, quantity: qty }];
  });
}

export async function removeCartItem(productId: string): Promise<void> {
  await mutateCart((items) => items.filter((i) => i.productId !== productId));
}

export async function clearCart(): Promise<void> {
  await writeCookie({ items: [], v: 1 });
}
