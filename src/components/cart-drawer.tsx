"use client";

import { ShoppingCart } from "lucide-react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useCart } from "@/lib/cart/client";
import { cn } from "@/lib/utils";

/**
 * Lightweight cart preview. The real line-item rendering lives at
 * `/cart` (server-rendered, fetches via `getCart()`); this drawer just
 * shows the badge + a CTA to navigate there. We avoid duplicating the
 * line items inside the drawer because the cookie is the source of
 * truth and the client mirror only knows the count.
 */
export function CartDrawer() {
  const { itemCount } = useCart();
  return (
    <Sheet>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Open cart (${itemCount} items)`}
          />
        }
      >
        <span className="relative inline-flex">
          <ShoppingCart />
          {itemCount > 0 ? (
            <span className="-right-1 -top-1 absolute inline-flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground tabular-nums">
              {itemCount > 99 ? "99+" : itemCount}
            </span>
          ) : null}
        </span>
      </SheetTrigger>
      <SheetContent side="right" className="w-72">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <ShoppingCart className="size-4" />
            Cart
          </SheetTitle>
        </SheetHeader>
        <div className="px-4 pb-4">
          {itemCount > 0 ? (
            <p className="text-muted-foreground text-sm">
              {itemCount} {itemCount === 1 ? "item" : "items"} in your cart.
            </p>
          ) : (
            <p className="text-muted-foreground text-sm">Your cart is empty.</p>
          )}
          <Link
            href="/cart"
            className={cn(
              buttonVariants({ size: "sm" }),
              "mt-4 w-full justify-center",
            )}
          >
            View cart
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  );
}
