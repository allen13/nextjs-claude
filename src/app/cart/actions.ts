"use server";

import { revalidatePath } from "next/cache";
import {
  addToCart as addToCartCookie,
  getCart,
  removeCartItem as removeCartItemCookie,
  setCartItemQuantity,
} from "@/lib/cart/server";

export type CartActionResult = {
  error: string | null;
  itemCount: number;
};

/**
 * The cart works for anonymous users by design. We deliberately do NOT
 * call requireSession() here — auth is enforced at checkout (Phase 3).
 */
export async function addToCart(
  productId: string,
  qty = 1,
): Promise<CartActionResult> {
  try {
    await addToCartCookie(productId, qty);
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Could not add to cart",
      itemCount: (await getCart()).itemCount,
    };
  }
  revalidatePath("/cart");
  revalidatePath("/");
  const cart = await getCart();
  return { error: null, itemCount: cart.itemCount };
}

export async function updateCartItem(
  productId: string,
  qty: number,
): Promise<CartActionResult> {
  await setCartItemQuantity(productId, qty);
  revalidatePath("/cart");
  const cart = await getCart();
  return { error: null, itemCount: cart.itemCount };
}

export async function removeCartItem(
  productId: string,
): Promise<CartActionResult> {
  await removeCartItemCookie(productId);
  revalidatePath("/cart");
  const cart = await getCart();
  return { error: null, itemCount: cart.itemCount };
}
