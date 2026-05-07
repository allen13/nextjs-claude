"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

/**
 * Minimal client-side cart state mirror. The server (cart cookie) is
 * authoritative — totals and prices ALWAYS come from the server. This
 * context only holds the visible item count so the navbar badge can
 * update optimistically without a round-trip.
 *
 * Real line-item rendering belongs on /cart, which fetches via
 * `getCart()` server-side.
 */
type CartContextValue = {
  itemCount: number;
  setItemCount: (n: number) => void;
};

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({
  initialItemCount,
  children,
}: {
  initialItemCount: number;
  children: ReactNode;
}) {
  const [itemCount, setItemCountState] = useState(initialItemCount);
  const setItemCount = useCallback((n: number) => {
    setItemCountState(Math.max(0, Math.floor(n)));
  }, []);
  const value = useMemo(
    () => ({ itemCount, setItemCount }),
    [itemCount, setItemCount],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used inside <CartProvider>");
  }
  return ctx;
}
