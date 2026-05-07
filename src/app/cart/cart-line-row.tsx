"use client";

import { Minus, Plus, Trash2 } from "lucide-react";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useCart } from "@/lib/cart/client";
import { removeCartItem, updateCartItem } from "./actions";

type CartLineRowProps = {
  productId: string;
  quantity: number;
};

export function CartLineRow({ productId, quantity }: CartLineRowProps) {
  const [pending, startTransition] = useTransition();
  const { setItemCount } = useCart();

  function dispatch(qty: number) {
    startTransition(async () => {
      const action =
        qty <= 0 ? removeCartItem(productId) : updateCartItem(productId, qty);
      const res = await action;
      setItemCount(res.itemCount);
    });
  }

  function remove() {
    startTransition(async () => {
      const res = await removeCartItem(productId);
      setItemCount(res.itemCount);
    });
  }

  return (
    <div className="mt-2 flex items-center gap-2">
      <div className="inline-flex items-center rounded-md border border-border">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Decrease quantity"
          disabled={pending}
          onClick={() => dispatch(quantity - 1)}
        >
          <Minus />
        </Button>
        <span className="min-w-6 px-1 text-center text-sm tabular-nums">
          {quantity}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Increase quantity"
          disabled={pending}
          onClick={() => dispatch(quantity + 1)}
        >
          <Plus />
        </Button>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Remove item"
        disabled={pending}
        onClick={remove}
      >
        <Trash2 />
      </Button>
    </div>
  );
}
