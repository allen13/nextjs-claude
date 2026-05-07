/**
 * Pure cart cookie codec — HMAC-signed JSON, no Next/server-only
 * dependencies. Lives outside server.ts so it can be unit-tested under
 * bun:test (which can't import "server-only").
 *
 * The secret comes from NEON_AUTH_COOKIE_SECRET; the cart blast radius
 * is smaller than session, so we don't roll a separate secret.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export type CartCookieItem = { productId: string; quantity: number };
export type CartCookie = { items: CartCookieItem[]; v: 1 };

export const MAX_QUANTITY_PER_ITEM = 99;
export const MAX_DISTINCT_ITEMS = 50;

function getSecret(): string {
  const secret = process.env.NEON_AUTH_COOKIE_SECRET;
  if (!secret) {
    throw new Error(
      "NEON_AUTH_COOKIE_SECRET is not set; cart cookie signing requires it.",
    );
  }
  return secret;
}

function sign(payload: string): string {
  return createHmac("sha256", getSecret()).update(payload).digest("base64url");
}

function verify(payload: string, signature: string): boolean {
  const expected = sign(payload);
  if (expected.length !== signature.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}

export function encodeCart(cart: CartCookie): string {
  const payload = Buffer.from(JSON.stringify(cart)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function decodeCart(raw: string | undefined): CartCookie {
  if (!raw) return { items: [], v: 1 };
  const dot = raw.lastIndexOf(".");
  if (dot <= 0) return { items: [], v: 1 };
  const payload = raw.slice(0, dot);
  const signature = raw.slice(dot + 1);
  if (!verify(payload, signature)) return { items: [], v: 1 };
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (
      !parsed ||
      typeof parsed !== "object" ||
      parsed.v !== 1 ||
      !Array.isArray(parsed.items)
    ) {
      return { items: [], v: 1 };
    }
    const items: CartCookieItem[] = [];
    for (const raw of parsed.items as unknown[]) {
      if (
        raw &&
        typeof raw === "object" &&
        typeof (raw as CartCookieItem).productId === "string" &&
        typeof (raw as CartCookieItem).quantity === "number" &&
        (raw as CartCookieItem).quantity > 0
      ) {
        items.push({
          productId: (raw as CartCookieItem).productId,
          quantity: Math.min(
            MAX_QUANTITY_PER_ITEM,
            Math.floor((raw as CartCookieItem).quantity),
          ),
        });
      }
    }
    return { items: items.slice(0, MAX_DISTINCT_ITEMS), v: 1 };
  } catch {
    return { items: [], v: 1 };
  }
}
