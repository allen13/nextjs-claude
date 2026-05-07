import "server-only";

import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { stripe } from "./stripe";

/**
 * Get-or-create a Stripe Customer for a Neon Auth user, caching the
 * resulting customer ID on `users_meta`. Idempotent.
 */
export async function getOrCreateStripeCustomer(
  userId: string,
  email: string,
): Promise<string> {
  const [existing] = await db
    .select({ stripeCustomerId: schema.usersMeta.stripeCustomerId })
    .from(schema.usersMeta)
    .where(eq(schema.usersMeta.userId, userId))
    .limit(1);
  if (existing?.stripeCustomerId) {
    return existing.stripeCustomerId;
  }

  const customer = await stripe.customers.create({
    email,
    metadata: { neon_user_id: userId },
  });

  await db
    .insert(schema.usersMeta)
    .values({ userId, stripeCustomerId: customer.id })
    .onConflictDoUpdate({
      target: schema.usersMeta.userId,
      set: { stripeCustomerId: customer.id, updatedAt: new Date() },
    });

  return customer.id;
}
