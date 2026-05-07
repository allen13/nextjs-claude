"use client";

import { useState, useTransition } from "react";
import { addToCart } from "@/app/cart/actions";
import { Button } from "@/components/ui/button";
import { useCart } from "@/lib/cart/client";

type AddToCartButtonProps = {
  productId: string;
  productName: string;
};

/**
 * Phase 2: real client-side cart wiring. Calls the addToCart Server
 * Action, updates the navbar badge via the CartProvider mirror, and
 * shows a brief "Added" confirmation. Phase 3 will reuse this exact
 * flow — only the eventual `/cart` "Checkout" button changes.
 */
export function AddToCartButton({
  productId,
  productName,
}: AddToCartButtonProps) {
  const [pending, startTransition] = useTransition();
  const [justAdded, setJustAdded] = useState(false);
  const { setItemCount } = useCart();

  function handleClick() {
    startTransition(async () => {
      const res = await addToCart(productId, 1);
      if (res.error) {
        window.alert(res.error);
        return;
      }
      setItemCount(res.itemCount);
      setJustAdded(true);
      window.setTimeout(() => setJustAdded(false), 1500);
    });
  }

  return (
    <Button
      type="button"
      size="lg"
      disabled={pending}
      onClick={handleClick}
      aria-label={`Add ${productName} to cart`}
    >
      {pending ? "Adding…" : justAdded ? "Added!" : "Add to cart"}
    </Button>
  );
}
