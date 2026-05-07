import { eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { dbAdmin, schema } from "@/lib/db/admin";
import { recordAudit } from "@/lib/payments/audit";
import { stripe } from "@/lib/payments/stripe";

/**
 * Stripe webhook handler.
 *
 * Auth boundary: signature verification with STRIPE_WEBHOOK_SECRET. We
 * do NOT trust the JSON body until `constructEvent` confirms it.
 *
 * Dedup: every event id is INSERTed into `stripe_events` first; on
 * conflict (duplicate) we 200 and skip. Stripe retries failures up to
 * a few days, so this matters for at-least-once semantics.
 *
 * Source-of-truth: this is where orders are created. `/checkout/success`
 * is purely a thanks page — never trust the redirect for capture.
 */

if (!process.env.STRIPE_WEBHOOK_SECRET) {
  console.warn(
    "[stripe-webhook] STRIPE_WEBHOOK_SECRET is not set — webhooks will 400",
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const sigHeader = request.headers.get("stripe-signature");
  if (!sigHeader) {
    return NextResponse.json({ error: "missing signature" }, { status: 400 });
  }
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return NextResponse.json(
      { error: "webhook secret not configured" },
      { status: 500 },
    );
  }

  // We need the raw body bytes for signature verification — Stripe
  // computes the HMAC over the exact payload Stripe sent. JSON.parse
  // would normalize whitespace and break the signature.
  const rawBody = await request.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, sigHeader, webhookSecret);
  } catch (err) {
    return NextResponse.json(
      { error: `signature: ${err instanceof Error ? err.message : "invalid"}` },
      { status: 400 },
    );
  }

  // Dedup: claim the event id. If we already processed this id, the
  // INSERT throws a PK violation and we 200 (Stripe stops retrying).
  try {
    await dbAdmin
      .insert(schema.stripeEvents)
      .values({ id: event.id, type: event.type });
  } catch {
    // Already processed.
    return NextResponse.json({ received: true, duplicate: true });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
        await handleCheckoutCompleted(event);
        break;
      case "checkout.session.expired":
        await handleCheckoutExpired(event);
        break;
      case "charge.refunded":
        await handleChargeRefunded(event);
        break;
      case "payment_intent.payment_failed":
        await handlePaymentFailed(event);
        break;
      default:
        // Unhandled event types: log to audit_log so we have a record
        // of what we *could* be capturing, then ack.
        await recordAudit(dbAdmin, {
          userId: null,
          action: `stripe.event.unhandled`,
          resourceType: "stripe_event",
          resourceId: event.id,
          metadata: { type: event.type },
        });
    }
  } catch (err) {
    // Don't 500 to Stripe — that triggers retry, which would re-INSERT
    // into stripe_events (already claimed) and short-circuit forever.
    // Log loudly and ack; the audit_log row above tells us something
    // went wrong on this event id.
    console.error("[stripe-webhook] handler failure for", event.id, err);
    await recordAudit(dbAdmin, {
      userId: null,
      action: "stripe.event.handler_error",
      resourceType: "stripe_event",
      resourceId: event.id,
      metadata: {
        type: event.type,
        error: err instanceof Error ? err.message : String(err),
      },
    }).catch(() => {});
  }

  return NextResponse.json({ received: true });
}

async function handleCheckoutCompleted(event: Stripe.Event): Promise<void> {
  const session = event.data.object as Stripe.Checkout.Session;
  const userId =
    typeof session.metadata?.neon_user_id === "string"
      ? session.metadata.neon_user_id
      : null;
  if (!userId) {
    await recordAudit(dbAdmin, {
      userId: null,
      action: "order.created.skipped",
      resourceType: "stripe_session",
      resourceId: session.id,
      metadata: {
        reason: "missing neon_user_id in session metadata",
      },
    });
    return;
  }

  // Pull line items separately — `session.line_items` is null on the
  // event payload by default; we have to request it.
  const lineItems = await stripe.checkout.sessions.listLineItems(session.id, {
    limit: 100,
    expand: ["data.price.product"],
  });

  await dbAdmin.transaction(async (tx) => {
    // Use INSERT ... ON CONFLICT so retries are safe even though we
    // also dedup at the event level.
    const [order] = await tx
      .insert(schema.orders)
      .values({
        userId,
        stripeCheckoutSessionId: session.id,
        stripePaymentIntentId:
          typeof session.payment_intent === "string"
            ? session.payment_intent
            : (session.payment_intent?.id ?? null),
        status: "paid",
        totalCents: session.amount_total ?? 0,
        currency: session.currency ?? "usd",
      })
      .onConflictDoNothing({ target: schema.orders.stripeCheckoutSessionId })
      .returning({ id: schema.orders.id });

    if (!order) {
      // Order already existed — re-entry from a Stripe replay we somehow
      // missed in stripe_events dedup. Audit and bail.
      await recordAudit(tx, {
        userId,
        action: "order.created.duplicate",
        resourceType: "stripe_session",
        resourceId: session.id,
      });
      return;
    }

    for (const li of lineItems.data) {
      const priceId = typeof li.price?.id === "string" ? li.price.id : null;
      const stripeProduct =
        li.price && typeof li.price.product === "object"
          ? li.price.product
          : null;
      const productName =
        (stripeProduct && "name" in stripeProduct
          ? (stripeProduct as Stripe.Product).name
          : null) ??
        li.description ??
        "Unknown item";

      // Resolve our internal product id from the Stripe metadata we
      // stamped during sync (stripeProduct.metadata.internal_id).
      let productId: string | null = null;
      if (
        stripeProduct &&
        "metadata" in stripeProduct &&
        typeof (stripeProduct as Stripe.Product).metadata?.internal_id ===
          "string"
      ) {
        productId =
          (stripeProduct as Stripe.Product).metadata.internal_id ?? null;
      }

      await tx.insert(schema.orderItems).values({
        orderId: order.id,
        productId,
        productName,
        unitPriceCents: li.price?.unit_amount ?? 0,
        quantity: li.quantity ?? 1,
      });
      // Reference price IDs in audit metadata for traceability.
      void priceId;
    }

    await recordAudit(tx, {
      userId,
      action: "order.created",
      resourceType: "order",
      resourceId: order.id,
      afterState: {
        status: "paid",
        totalCents: session.amount_total ?? 0,
        stripeCheckoutSessionId: session.id,
      },
      metadata: { eventId: event.id },
    });
  });
}

async function handleCheckoutExpired(event: Stripe.Event): Promise<void> {
  const session = event.data.object as Stripe.Checkout.Session;
  const userId =
    typeof session.metadata?.neon_user_id === "string"
      ? session.metadata.neon_user_id
      : null;
  await recordAudit(dbAdmin, {
    userId,
    action: "checkout.expired",
    resourceType: "stripe_session",
    resourceId: session.id,
    metadata: { eventId: event.id },
  });
}

async function handleChargeRefunded(event: Stripe.Event): Promise<void> {
  const charge = event.data.object as Stripe.Charge;
  const piId =
    typeof charge.payment_intent === "string" ? charge.payment_intent : null;
  if (!piId) return;

  const [existing] = await dbAdmin
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.stripePaymentIntentId, piId))
    .limit(1);
  if (!existing) {
    await recordAudit(dbAdmin, {
      userId: null,
      action: "order.refunded.no_match",
      resourceType: "stripe_charge",
      resourceId: charge.id,
      metadata: { eventId: event.id, paymentIntentId: piId },
    });
    return;
  }

  await dbAdmin.transaction(async (tx) => {
    await tx
      .update(schema.orders)
      .set({ status: "refunded", updatedAt: new Date() })
      .where(eq(schema.orders.id, existing.id));
    await recordAudit(tx, {
      userId: existing.userId,
      action: "order.refunded",
      resourceType: "order",
      resourceId: existing.id,
      beforeState: { status: existing.status },
      afterState: { status: "refunded" },
      metadata: { eventId: event.id, chargeId: charge.id },
    });
  });
}

async function handlePaymentFailed(event: Stripe.Event): Promise<void> {
  const pi = event.data.object as Stripe.PaymentIntent;
  await recordAudit(dbAdmin, {
    userId:
      typeof pi.metadata?.neon_user_id === "string"
        ? pi.metadata.neon_user_id
        : null,
    action: "payment.failed",
    resourceType: "stripe_payment_intent",
    resourceId: pi.id,
    metadata: {
      eventId: event.id,
      lastError: pi.last_payment_error?.message ?? null,
    },
  });
}
