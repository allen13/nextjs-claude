"use server";

import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { getCart } from "@/lib/cart/server";
import { getOrCreateStripeCustomer } from "@/lib/payments/customer";
import { getAppUrl, stripe } from "@/lib/payments/stripe";

/**
 * Build a Stripe Checkout session for the current cart and redirect
 * the user there.
 *
 * Auth: anonymous users are bounced to sign-in (Phase 3 decision A —
 * simple `?redirectTo=/cart`; user clicks Checkout again after
 * signing in).
 *
 * Idempotency: keyed on `${userId}:checkout:${cartHash}`. A page
 * refresh that re-submits the same cart re-uses the existing Checkout
 * session, avoiding a stripe-side dup. The cart hash is over the
 * resolved (server-validated) line items, so client tampering is
 * irrelevant.
 *
 * Order capture happens in Phase 4 via the webhook — we DON'T write
 * an `orders` row here. Trusting the redirect to /success would let
 * a user fake a successful purchase by hitting the URL directly.
 */
export async function startCheckout(): Promise<void> {
  const { data } = await auth.getSession();
  if (!data?.user) {
    redirect("/auth/sign-in?redirectTo=/cart");
  }

  const cart = await getCart();
  if (cart.items.length === 0) {
    redirect("/cart");
  }

  // Resolve every line item to a Stripe Price ID. Anything missing a
  // mapping aborts checkout with an instructive message — the operator
  // has to run `bun run stripe:sync` first.
  const productIds = cart.items.map((i) => i.productId);
  const { db, schema } = await import("@/lib/db");
  const { inArray } = await import("drizzle-orm");
  const productRows = await db
    .select({
      id: schema.products.id,
      stripePriceId: schema.products.stripePriceId,
      name: schema.products.name,
    })
    .from(schema.products)
    .where(inArray(schema.products.id, productIds));
  const priceById = new Map(productRows.map((p) => [p.id, p]));
  const lineItems: { price: string; quantity: number }[] = [];
  for (const line of cart.items) {
    const product = priceById.get(line.productId);
    if (!product?.stripePriceId) {
      throw new Error(
        `Product "${product?.name ?? line.productId}" has no stripePriceId — run \`bun run stripe:sync\` first.`,
      );
    }
    lineItems.push({
      price: product.stripePriceId,
      quantity: line.quantity,
    });
  }

  // Hash the resolved line items (price IDs + quantities) so the
  // idempotency key doesn't drift across cart cookie format quirks.
  const cartHash = createHash("sha256")
    .update(JSON.stringify(lineItems))
    .digest("hex")
    .slice(0, 16);
  const idempotencyKey = `${data.user.id}:checkout:${cartHash}`;

  const customerId = await getOrCreateStripeCustomer(
    data.user.id,
    data.user.email,
  );

  const appUrl = getAppUrl();
  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      customer: customerId,
      line_items: lineItems,
      success_url: `${appUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/checkout/cancel`,
      metadata: {
        neon_user_id: data.user.id,
      },
    },
    { idempotencyKey },
  );

  if (!session.url) {
    throw new Error("Stripe did not return a Checkout URL");
  }
  redirect(session.url);
}
