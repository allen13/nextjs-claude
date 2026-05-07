import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * Phase 3 cancel landing. The cart is preserved (we never call
 * clearCart on the cancel path), so the user can retry checkout
 * without re-adding items.
 */
export default function CheckoutCancelPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-16 sm:px-6">
      <h1 className="font-heading font-semibold text-3xl">
        Checkout cancelled
      </h1>
      <p className="mt-4 text-muted-foreground text-sm">
        Your cart is still here — head back when you're ready.
      </p>
      <div className="mt-8 flex gap-2">
        <Link
          href="/cart"
          className={cn(
            buttonVariants({ variant: "default", size: "default" }),
          )}
        >
          Back to cart
        </Link>
        <Link
          href="/shop"
          className={cn(
            buttonVariants({ variant: "outline", size: "default" }),
          )}
        >
          Keep shopping
        </Link>
      </div>
    </main>
  );
}
