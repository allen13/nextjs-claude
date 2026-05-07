# src/app/api/webhooks/stripe/

Owner: **payments-engineer**.

Stripe webhook handler. **The auth boundary is signature verification.**
Anything that bypasses `stripe.webhooks.constructEvent` is a critical bug.

## Local dev workflow

```sh
# Terminal 1: start the app
bun dev

# Terminal 2: forward Stripe events into the local handler
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```

The CLI prints a `whsec_...` signing secret on startup — copy it into
`.env.local` as `STRIPE_WEBHOOK_SECRET` and restart `bun dev`. The
secret is stable across `stripe listen` restarts (tied to your CLI auth).

To trigger a test event without making a real charge:

```sh
stripe trigger checkout.session.completed
```

You'll see the request hit this handler in the dev-server logs.

## Why service-role DB?

Webhooks have no user JWT — Stripe doesn't authenticate as our user.
RLS would block every write. The handler imports `dbAdmin` from
`src/lib/db/admin.ts` which uses the unrestricted `DATABASE_URL`
connection. This is OK because the signature verification at the top
of the handler is the auth boundary; once we trust the event, we trust
its `metadata.neon_user_id` as the row owner.

## Idempotency

1. **Event-level dedup**: every `event.id` is INSERTed into
   `stripe_events`. Conflict → already processed → return 200.
2. **Row-level dedup**: `orders.stripe_checkout_session_id` is unique;
   `INSERT ... ON CONFLICT DO NOTHING` makes order creation safe even
   if the event-level dedup is bypassed.

If a handler raises, we still 200 to Stripe (otherwise it retries, and
the event-level dedup short-circuits the retry forever). The failure is
captured in `audit_log` with `action: "stripe.event.handler_error"`.

## Audit log

Every state change writes to `audit_log` inside the same transaction.
This is non-negotiable — money flows must be reconstructable. If you
add a new event type, add a `recordAudit(...)` call too. The
`security-reviewer` agent flags missing audit entries.
