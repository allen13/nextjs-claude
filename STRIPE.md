# STRIPE.md

One-time Stripe setup for this project. **Do this before running the Phase 3
`/feature` prompt in `STRIPE_COMMERCE.md`.** Revisit only when rotating keys
or moving to production.

This is the human-side setup. The implementation work (SDK install, code,
schemas) is handled by `payments-engineer` during the build phases — see
[`STRIPE_COMMERCE.md`](STRIPE_COMMERCE.md).

---

## Prerequisites

- A Stripe account (free; sign up at https://stripe.com).
- macOS / Linux / Windows shell.
- This repo's `.env.local` already created (`cp .example.env.local .env.local`).

You can do Phase 0–2 of `STRIPE_COMMERCE.md` (catalog, detail, cart) without
any Stripe setup. Come back here before Phase 3.

---

## Part 1 — Stripe account + test mode

1. **Create the account** at https://dashboard.stripe.com/register. You
   don't need to complete the "activate your account" steps that ask for
   business details — those are for live mode, which you don't want yet.

2. **Confirm you're in Test Mode.** Top-left of the dashboard, there's a
   toggle. It should say **Test mode** (orange badge). Every section of
   the dashboard has a separate test/live view; data created in test mode
   stays in test mode.

3. **The two-mode mental model** (important):
   - **Test mode**: free, fake money, fake card numbers (4242 4242 4242
     4242). Everything you do here is sandboxed. Stripe sends you no
     real emails, charges no real cards.
   - **Live mode**: real money. Different API keys. Different webhook
     endpoint. We will not touch this until production deploy. The
     `SessionStart` hook in this repo will warn you if a live secret key
     ever ends up in `.env.local`.

---

## Part 2 — API keys (test mode)

1. In the dashboard, go to **Developers → API keys**
   (https://dashboard.stripe.com/test/apikeys).

2. Copy these two values:
   - **Publishable key** (`pk_test_...`) — safe to expose to the browser.
   - **Secret key** (`sk_test_...`) — server-only. Never commits;
     `.env.local` is gitignored.

3. Add to `.env.local`:

   ```bash
   # Stripe (test mode)
   STRIPE_SECRET_KEY=sk_test_REPLACE_ME
   STRIPE_PUBLISHABLE_KEY=pk_test_REPLACE_ME
   NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_REPLACE_ME

   # Where Stripe Checkout redirects back to
   NEXT_PUBLIC_APP_URL=http://localhost:3000
   ```

   `STRIPE_PUBLISHABLE_KEY` and `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` hold
   the same value. The first is for server-side use (consistent with our
   server config naming); the second is what `@stripe/stripe-js` reads in
   the browser.

4. Restart `bun dev` so Next.js picks up the new env vars.

> ⚠️ **Never paste a `sk_live_*` key into `.env.local`.** The
> `SessionStart` hook (`session-start.sh`) will surface a warning if you
> do. If you ever need to test against live, use a separate production
> environment (Vercel, etc.) — never mix live keys with local dev.

---

## Part 3 — Stripe CLI (for local webhook testing)

You need this for **Phase 4 onward** — the Stripe CLI forwards webhook
events from Stripe to your local dev server. Without it, the dashboard
can't reach `localhost:3000`.

### Install

```bash
# macOS
brew install stripe/stripe-cli/stripe

# Other platforms
# https://docs.stripe.com/stripe-cli#install
```

### Authenticate

```bash
stripe login
```

This opens a browser, asks you to authorize the CLI, and stores a token
locally (`~/.config/stripe/config.toml`). One-time setup.

### Verify

```bash
stripe customers list --limit 1
```

If that returns JSON (even if it's an empty list), you're good.

---

## Part 4 — Webhook secret

You need this **before** running the Phase 4 `/feature` prompt (the
webhook handler).

1. In one terminal, run:

   ```bash
   stripe listen --forward-to localhost:3000/api/webhooks/stripe
   ```

2. Stripe CLI prints something like:

   ```
   > Ready! You are using Stripe API Version [...]. Your webhook signing
     secret is whsec_a1b2c3d4...
   ```

   That `whsec_...` is your webhook signing secret. **It's distinct from
   the secret API key** — it only verifies webhook payloads, doesn't grant
   API access.

3. Add to `.env.local`:

   ```bash
   STRIPE_WEBHOOK_SECRET=whsec_REPLACE_ME
   ```

4. Leave `stripe listen` running in that terminal while you develop. Any
   webhook event Stripe fires (real or simulated) will be forwarded to
   `http://localhost:3000/api/webhooks/stripe` and logged in your CLI
   output.

5. To trigger a test event without making a real charge:

   ```bash
   stripe trigger checkout.session.completed
   ```

   You'll see the webhook hit your handler in the dev-server logs.

> The CLI's webhook secret is stable across `stripe listen` restarts (it's
> tied to your CLI auth, not regenerated). So once it's in `.env.local`,
> you don't need to re-copy it.

---

## Part 5 — Test cards

In test mode, only fake cards work. The most useful ones:

| Card number          | Behavior                                    |
|----------------------|---------------------------------------------|
| 4242 4242 4242 4242  | Successful payment                          |
| 4000 0000 0000 9995  | Declined (insufficient funds)               |
| 4000 0000 0000 0002  | Declined (generic decline)                  |
| 4000 0027 6000 3184  | Requires 3D Secure authentication           |
| 4000 0025 0000 3155  | 3DS authentication required, then succeeds  |

For all of them:
- **Expiry**: any future date (e.g., `12/34`)
- **CVC**: any 3 digits (e.g., `123`)
- **ZIP**: any 5 digits (e.g., `12345`)
- **Name**: anything

Full reference: https://docs.stripe.com/testing#cards

---

## Part 6 — Webhook events we'll listen for

Phase 4 of the build will register handlers for these. Listed here so you
know what to expect in the `stripe listen` output.

| Event                            | When it fires                                | We do                                                  |
|----------------------------------|----------------------------------------------|--------------------------------------------------------|
| `checkout.session.completed`     | After successful Checkout payment            | Insert `orders` + `order_items` rows; mark `paid`      |
| `checkout.session.expired`       | After Checkout session times out             | Audit log only (cart unchanged)                        |
| `charge.refunded`                | When a refund is processed (from Dashboard)  | Update `orders.status = 'refunded'`; audit log         |
| `payment_intent.payment_failed`  | Payment attempt failed                       | Audit log only                                         |

Phase 4's `security-reviewer` pass will check that every state-changing
event also writes to `audit_log`.

---

## Part 7 (later) — Production setup

**Skip this section until you're ready to deploy.** All the test-mode
work above stays exactly as-is; production is purely additive.

1. **Activate your Stripe account.** Dashboard → toggle to Live mode →
   complete the activation flow (business info, bank account, ID
   verification). This can take a few days for Stripe to approve.

2. **Get your live API keys.** `Developers → API keys` (live mode).
   These start with `sk_live_` / `pk_live_`.

3. **Add a production webhook endpoint.** `Developers → Webhooks → Add
   endpoint`. URL: `https://your-prod-domain.com/api/webhooks/stripe`.
   Select the events from Part 6. Stripe gives you a **separate**
   `whsec_...` for this endpoint — that's the production webhook secret.

4. **Set production env vars** in your hosting provider (Vercel, etc.),
   NOT in `.env.local`:
   - `STRIPE_SECRET_KEY=sk_live_...`
   - `STRIPE_PUBLISHABLE_KEY=pk_live_...`
   - `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_live_...`
   - `STRIPE_WEBHOOK_SECRET=whsec_<production endpoint secret>`
   - `NEXT_PUBLIC_APP_URL=https://your-prod-domain.com`

5. **Test in live mode carefully.** A common pattern: do a real $0.50
   purchase against your own card to confirm the flow, then refund
   yourself. Stripe's anti-fraud will get suspicious if you only ever
   test with $1 amounts on the same card.

> Live keys never go in `.env.local` on a developer machine. The
> `SessionStart` hook will warn loudly if they do.

---

## Part 8 (optional) — Stripe MCP server

Stripe ships an MCP server that gives Claude Code direct access to the
Stripe API (search docs, look up customers, query payments, etc.). Useful
for debugging in long sessions; **carries real risk** if you point it at
live mode.

To enable, add to `.mcp.json`:

```json
{
  "mcpServers": {
    "stripe": {
      "command": "npx",
      "args": ["-y", "@stripe/mcp", "--tools=all"],
      "env": {
        "STRIPE_SECRET_KEY": "sk_test_..."
      }
    }
  }
}
```

**Strong recommendation**: only ever point this at a `sk_test_*` key. A
mistake here means Claude can `customers.delete()` against live data.
Better to keep the MCP scoped to test mode and use the dashboard for
production debugging.

---

## Troubleshooting

| Symptom                                        | Likely cause                                                         |
|-----------------------------------------------|----------------------------------------------------------------------|
| `Stripe.errors.StripeAuthenticationError`     | Wrong `STRIPE_SECRET_KEY` or you swapped test/live by accident       |
| Webhook handler returns 400 "signature: …"    | `STRIPE_WEBHOOK_SECRET` doesn't match the running `stripe listen`    |
| Webhook handler returns 200 but no order row  | Check the `stripe_events` table — likely a duplicate event ID        |
| `stripe listen` exits immediately              | You're not logged in; run `stripe login` first                       |
| Browser shows "ERR: Stripe is not defined"     | `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` is missing or `bun dev` didn't restart |
| Checkout redirects to `about:blank`            | `NEXT_PUBLIC_APP_URL` not set or wrong; success/cancel URLs malformed |
| Live key warning at session start              | Replace with `sk_test_*` immediately. The hook is doing its job.     |

---

## TL;DR setup checklist

When you're ready for Phase 3 of `STRIPE_COMMERCE.md`:

- [ ] Stripe account created, in **Test mode**
- [ ] `STRIPE_SECRET_KEY` (sk_test_), `STRIPE_PUBLISHABLE_KEY` (pk_test_),
      `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_APP_URL` in
      `.env.local`
- [ ] `stripe` CLI installed and `stripe login` succeeded
- [ ] `bun dev` restarted to pick up the new env vars

When you're ready for Phase 4:

- [ ] `stripe listen --forward-to localhost:3000/api/webhooks/stripe`
      running in a dedicated terminal
- [ ] `STRIPE_WEBHOOK_SECRET` (whsec_) from that listen output added to
      `.env.local`
- [ ] `bun dev` restarted again

Then `/feature` away.
