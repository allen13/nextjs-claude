import { eq } from "drizzle-orm";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { auth } from "@/lib/auth/server";
import { clearCart } from "@/lib/cart/server";
import { dbAdmin, schema } from "@/lib/db/admin";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type SuccessPageProps = {
  searchParams: Promise<{ session_id?: string }>;
};

/**
 * Phase 4 success landing.
 *
 * The webhook is the source of truth for order capture; this page only
 * confirms to the buyer that their session was processed and clears
 * their cart cookie if the matching order has landed.
 *
 * If the webhook hasn't fired yet (eventual consistency window), we
 * still show the thank-you copy but skip the cart clear — the next
 * page load will retry. Worst case: cart still has items but the
 * order is real, which is recoverable.
 */
export default async function CheckoutSuccessPage({
  searchParams,
}: SuccessPageProps) {
  const params = await searchParams;
  const sessionId = params.session_id;

  if (sessionId) {
    const { data } = await auth.getSession();
    if (data?.user) {
      const [order] = await dbAdmin
        .select({
          id: schema.orders.id,
          userId: schema.orders.userId,
        })
        .from(schema.orders)
        .where(eq(schema.orders.stripeCheckoutSessionId, sessionId))
        .limit(1);
      // Only clear if the session belongs to the current user. Guards
      // against a leaked session_id used to wipe someone else's cart.
      if (order && order.userId === data.user.id) {
        await clearCart();
      }
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-16 sm:px-6">
      <h1 className="font-heading font-semibold text-3xl">Thanks!</h1>
      <p className="mt-4 text-muted-foreground text-sm">
        Your order is being processed. You'll receive an email confirmation
        shortly. Once the payment webhook lands, the order will appear in your{" "}
        <Link href="/account/orders" className="underline underline-offset-4">
          order history
        </Link>
        .
      </p>
      <div className="mt-8 flex gap-2">
        <Link
          href="/shop"
          className={cn(
            buttonVariants({ variant: "default", size: "default" }),
          )}
        >
          Keep shopping
        </Link>
      </div>
    </main>
  );
}
