# src/app/api/

Owner: **backend-engineer** (auth proxy, generic handlers); **payments-engineer** (webhooks).

## Existing route folders

- `src/app/api/auth/[...path]/route.ts` — Neon Auth proxy, exports `auth.handler()` (GET, POST). Don't modify; it's a one-liner.
- `src/app/api/webhooks/` — inbound webhooks from external services (Stripe, etc.). See "Webhook handlers" below.

## Don't add other route handlers without a strong reason

Server Actions are almost always a better fit for our patterns:
- Actions are co-located with the page that uses them.
- They auto-handle CSRF, can `revalidatePath`, and integrate with React's
  pending state via `useFormStatus`.
- The auth boundary is one line (`await requireSession()`) instead of
  manually checking cookies.

Add a route handler here ONLY when:
1. **Webhooks** — inbound POST from an external service (Stripe, GitHub, etc.). Owner: payments-engineer if it's payment-related, otherwise backend-engineer. Folder: `src/app/api/webhooks/<source>/route.ts`.
2. **Streaming responses** — Server Actions don't support streams; route handlers do.
3. **External integrations** — third-party callbacks that can't go through Server Actions (rare).

## Webhook handlers (payments-engineer territory)

Hard rules — `security-reviewer` will reject if any are missing:

1. **Verify the signature first.** Read `req.text()` (raw bytes — `req.json()` corrupts the signature), then `provider.webhooks.constructEvent(body, sig, secret)`. On throw, return 400.
2. **Dedup by event ID.** Insert into a `<provider>_events` table with a unique constraint on the event ID. If insert fails, the event was already processed — return 200, exit.
3. **Use a service-role DB connection** (e.g., `dbAdmin`) for state changes. Webhooks have no user session, so RLS would block them. The signature verification is the auth boundary.
4. **Wrap mutations in a transaction.** Half-applied state during a webhook crash is hard to clean up.
5. **Always return 200 on duplicate / already-processed events.** Returning 4xx makes the provider retry, which compounds the problem.
6. **Audit-log every state change.** Webhooks are async — without an audit log, you can't reconstruct what happened.
