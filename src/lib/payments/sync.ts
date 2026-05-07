import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { stripe } from "./stripe";

/**
 * Push every active product without a `stripePriceId` up to Stripe and
 * persist the resulting Price ID. Idempotent — products with an
 * existing `stripePriceId` are skipped. Run via `bun run stripe:sync`.
 *
 * Stripe Products and Prices are immutable in important ways: you can't
 * change a Price's amount once created. If you change the price in our
 * DB, this sync will currently NOT push a new Stripe Price. That's a
 * v2 problem; the seeded prices are stable for v0.
 */
export async function syncActiveProductsToStripe(): Promise<{
  created: number;
  skipped: number;
}> {
  const candidates = await db
    .select()
    .from(schema.products)
    .where(
      and(
        eq(schema.products.isActive, true),
        isNull(schema.products.stripePriceId),
      ),
    );

  let created = 0;
  for (const product of candidates) {
    const stripeProduct = await stripe.products.create({
      name: product.name,
      description: product.description || undefined,
      images: product.imageUrl ? [product.imageUrl] : undefined,
      metadata: { internal_id: product.id, slug: product.slug },
    });

    const price = await stripe.prices.create({
      product: stripeProduct.id,
      unit_amount: product.priceCents,
      currency: product.currency,
    });

    await db
      .update(schema.products)
      .set({ stripePriceId: price.id, updatedAt: new Date() })
      .where(eq(schema.products.id, product.id));

    created += 1;
  }

  // Skipped = active rows that already have a price id.
  const total = await db
    .select({ id: schema.products.id })
    .from(schema.products)
    .where(eq(schema.products.isActive, true));
  const skipped = total.length - created;

  return { created, skipped };
}
