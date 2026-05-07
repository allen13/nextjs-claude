import Image from "next/image";
import Link from "next/link";
import { getCart } from "@/lib/cart/server";
import { CartLineRow } from "./cart-line-row";
import { CheckoutButton } from "./checkout-button";

export const dynamic = "force-dynamic";

function formatPrice(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export default async function CartPage() {
  const cart = await getCart();

  if (cart.items.length === 0) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
        <h1 className="font-heading font-semibold text-3xl">Cart</h1>
        <p className="mt-4 text-muted-foreground text-sm">
          Your cart is empty.{" "}
          <Link href="/shop" className="underline underline-offset-4">
            Browse the shop
          </Link>{" "}
          to add something.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="font-heading font-semibold text-3xl">Cart</h1>
      <p className="mt-2 text-muted-foreground text-sm">
        {cart.itemCount} {cart.itemCount === 1 ? "item" : "items"}
      </p>

      <ul className="mt-8 divide-y divide-border/60 rounded-lg border border-border/60 bg-card">
        {cart.items.map((line) => (
          <li key={line.productId} className="p-4">
            <div className="flex items-start gap-4">
              <div className="relative size-20 shrink-0 overflow-hidden rounded-md bg-muted">
                {line.imageUrl ? (
                  <Image
                    src={line.imageUrl}
                    alt={line.name}
                    fill
                    sizes="80px"
                    className="object-cover"
                  />
                ) : null}
              </div>
              <div className="min-w-0 flex-1">
                <Link
                  href={`/shop/${line.slug}`}
                  className="font-medium text-sm hover:underline"
                >
                  {line.name}
                </Link>
                <p className="mt-1 text-muted-foreground text-xs">
                  {formatPrice(line.unitPriceCents)} each
                </p>
                <CartLineRow
                  productId={line.productId}
                  quantity={line.quantity}
                />
              </div>
              <p className="font-semibold text-sm tabular-nums">
                {formatPrice(line.lineTotalCents)}
              </p>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-8 flex items-center justify-between rounded-lg border border-border/60 bg-card p-4">
        <span className="font-medium text-sm">Subtotal</span>
        <span className="font-semibold text-lg tabular-nums">
          {formatPrice(cart.subtotalCents)}
        </span>
      </div>

      <div className="mt-6 flex justify-end gap-2">
        <Link
          href="/shop"
          className="inline-flex h-9 items-center rounded-lg border border-border bg-background px-3 text-sm hover:bg-muted"
        >
          Continue shopping
        </Link>
        <CheckoutButton />
      </div>
    </main>
  );
}
