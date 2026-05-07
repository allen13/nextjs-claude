import Link from "next/link";
import { requireSession } from "@/lib/auth/require-session";
import { dataApi } from "@/lib/data-api/server";

export const dynamic = "force-dynamic";

type OrderRow = {
  id: string;
  stripe_checkout_session_id: string;
  status: string;
  total_cents: number;
  currency: string;
  created_at: string;
};

function formatPrice(cents: number, currency: string): string {
  // We only ship USD in v0; currency is here for future multi-currency.
  const symbol = currency.toLowerCase() === "usd" ? "$" : "";
  return `${symbol}${(cents / 100).toFixed(2)}`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString();
}

/**
 * Order history page. RLS on `orders` scopes the SELECT to the buyer
 * (`auth.user_id() = orders.user_id`), so we don't filter by user_id
 * here — the database does it for us. A different signed-in user
 * loading this URL sees only their own orders.
 */
export default async function AccountOrdersPage() {
  const session = await requireSession();

  const { data, error } = await dataApi
    .from("orders")
    .select(
      "id, stripe_checkout_session_id, status, total_cents, currency, created_at",
    )
    .order("created_at", { ascending: false });

  const orders = (data ?? []) as OrderRow[];

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <header className="mb-8">
        <h1 className="font-heading font-semibold text-3xl">Orders</h1>
        <p className="mt-2 text-muted-foreground text-sm">
          Signed in as {session.user.email}. RLS scopes this list to your
          purchases automatically.
        </p>
      </header>

      {error ? (
        <p className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-destructive text-sm">
          {error.message}
        </p>
      ) : orders.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No orders yet.{" "}
          <Link href="/shop" className="underline underline-offset-4">
            Browse the shop
          </Link>
          .
        </p>
      ) : (
        <ul className="divide-y divide-border/60 rounded-lg border border-border/60 bg-card">
          {orders.map((order) => (
            <li key={order.id} className="p-4">
              <Link
                href={`/account/orders/${order.id}`}
                className="flex items-center justify-between gap-4 hover:underline"
              >
                <div className="min-w-0">
                  <p className="font-medium text-sm">
                    Order {order.id.slice(0, 8)}
                  </p>
                  <p className="mt-1 text-muted-foreground text-xs">
                    {formatDate(order.created_at)} · {order.status}
                  </p>
                </div>
                <p className="font-semibold text-sm tabular-nums">
                  {formatPrice(order.total_cents, order.currency)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
