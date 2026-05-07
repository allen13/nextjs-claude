import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/require-session";
import { dataApi } from "@/lib/data-api/server";

export const dynamic = "force-dynamic";

type OrderRow = {
  id: string;
  stripe_checkout_session_id: string;
  stripe_payment_intent_id: string | null;
  status: string;
  total_cents: number;
  currency: string;
  created_at: string;
};

type OrderItemRow = {
  id: string;
  product_id: string | null;
  product_name: string;
  unit_price_cents: number;
  quantity: number;
};

function formatPrice(cents: number, currency: string): string {
  const symbol = currency.toLowerCase() === "usd" ? "$" : "";
  return `${symbol}${(cents / 100).toFixed(2)}`;
}

type OrderDetailPageProps = {
  params: Promise<{ id: string }>;
};

/**
 * Order detail page. RLS on `orders` (and `order_items` via the EXISTS
 * predicate on the parent order) scopes everything to the buyer; we
 * notFound() if the SELECT returns nothing, which covers both
 * "doesn't exist" and "belongs to another user" without distinguishing
 * (no enumeration leak).
 */
export default async function OrderDetailPage({
  params,
}: OrderDetailPageProps) {
  await requireSession();
  const { id } = await params;

  const { data: orderData } = await dataApi
    .from("orders")
    .select(
      "id, stripe_checkout_session_id, stripe_payment_intent_id, status, total_cents, currency, created_at",
    )
    .eq("id", id)
    .maybeSingle();
  const order = orderData as OrderRow | null;

  if (!order) {
    notFound();
  }

  const { data: itemsData } = await dataApi
    .from("order_items")
    .select("id, product_id, product_name, unit_price_cents, quantity")
    .eq("order_id", id);
  const items = (itemsData ?? []) as OrderItemRow[];

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <Link
        href="/account/orders"
        className="text-muted-foreground text-sm hover:underline"
      >
        ← All orders
      </Link>

      <h1 className="mt-4 font-heading font-semibold text-3xl">
        Order {order.id.slice(0, 8)}
      </h1>
      <p className="mt-2 text-muted-foreground text-sm">
        Placed {new Date(order.created_at).toLocaleString()} · {order.status}
      </p>

      <ul className="mt-8 divide-y divide-border/60 rounded-lg border border-border/60 bg-card">
        {items.map((item) => (
          <li
            key={item.id}
            className="flex items-center justify-between gap-4 p-4"
          >
            <div className="min-w-0">
              <p className="font-medium text-sm">{item.product_name}</p>
              <p className="mt-1 text-muted-foreground text-xs">
                {formatPrice(item.unit_price_cents, order.currency)} ×{" "}
                {item.quantity}
              </p>
            </div>
            <p className="font-semibold text-sm tabular-nums">
              {formatPrice(
                item.unit_price_cents * item.quantity,
                order.currency,
              )}
            </p>
          </li>
        ))}
      </ul>

      <div className="mt-8 flex items-center justify-between rounded-lg border border-border/60 bg-card p-4">
        <span className="font-medium text-sm">Total</span>
        <span className="font-semibold text-lg tabular-nums">
          {formatPrice(order.total_cents, order.currency)}
        </span>
      </div>
    </main>
  );
}
