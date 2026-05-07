# STRIPE_COMMERCE.md

> Status: **plan, not implemented.** Phased rollout for an e-commerce site
> on top of the existing Next.js + Neon stack. Each phase is one `/feature`
> invocation. We start simple — a public product grid with no checkout —
> and grow incrementally toward full Stripe Checkout + webhooks +
> order history.

## Ready-to-run prompt for Phase 0

This is the prompt we'll use to kick off Phase 0 in a **fresh context**
(after `/clear`). It's self-contained — the `feature-router` will read
this doc itself for the data model, decisions, and per-phase scope, so
the prompt below just bounds the work and locks in the open-question
answers.

```
/feature Build Phase 0 of the e-commerce site as documented in
STRIPE_COMMERCE.md.

Read STRIPE_COMMERCE.md before doing anything else — it has the full
data model, architectural decisions, and all phase boundaries. We are
ONLY building Phase 0 in this run; do not start Phase 1 or later.

Phase 0 scope (from the doc):
- products table with public-read RLS (active rows visible to both
  authenticated and anonymous roles; no user-side modify)
- A bun run db:seed:products script that idempotently inserts ~6
  sample products (t-shirt, mug, sticker pack, hoodie, hat, tote bag)
  using picsum.photos/seed/<slug>/600/600 placeholder images
- /shop page rendering a responsive grid via a server component
- A ProductCard component (server or client — your call based on
  whether any interactivity is needed)
- "Shop" entry in the navbar
- Integration test (tests/integration/products-rls.test.ts) covering:
  anonymous can read active products, cannot read inactive ones,
  cannot modify any

Decisions already locked in (do not re-litigate):
1. Anonymous catalog access uses Drizzle on the server, not an
   anonymous Data API JWT. The /shop server component imports `db`
   from src/lib/db/ and filters isActive=true itself. RLS on the
   products table still exists for when we add the Data API path
   later. Note this choice in src/lib/db/CLAUDE.md so future phases
   keep the convention.
2. USD only, prices stored as integer cents.
3. Placeholder images via picsum.photos.
4. No cart, no checkout, no Stripe — those are later phases.

Verification expected before declaring done:
- bun run lint passes
- bunx tsc --noEmit passes
- bun run test:integration passes (the new products-rls test plus
  the existing notes-rls test)
- /shop renders correctly when loaded in the browser (use the
  Claude_Preview MCP to take a screenshot and confirm the grid)

Phase 0 does NOT include: cart, checkout, Stripe SDK, auth requirement
on /shop, or any admin UI. Just the public catalog grid.
```

Once Phase 0 is green, we revisit and decide which open questions for
Phase 1+ need iterating before running the next phase's prompt.

---

## What we're building

A small storefront. Customers browse products, add to cart, check out via
Stripe, see their order history. Phase 0 ships nothing payment-related —
it's just a catalog page so we have something real to wire payments into
later.

**Out of scope for v1** (deliberately):

- Admin UI for managing products (we seed via a script; you edit the seed
  to change the catalog).
- Inventory / stock tracking.
- Discounts, coupons, gift cards.
- Multi-currency (hardcode USD).
- Saved addresses, multiple shipping addresses.
- Subscriptions / recurring billing.
- Email marketing, abandoned-cart recovery.
- Refund initiation from our UI (use the Stripe Dashboard; we just
  capture refund events via webhook).
- Guest checkout (we require sign-in before checkout to leverage RLS for
  order history).

These are all reasonable v2+ work. Calling them out so we don't accidentally
scope-creep into them in Phase 0.

---

## Architecture decisions (agreed up front)

These shape every phase, so let's pin them now.

| Decision | Choice | Why |
|---|---|---|
| Catalog source of truth | **Our DB** (Stripe holds Price IDs that we sync to) | Keeps the storefront editable in SQL/seed without dashboard round-trips. Stripe is just the payment rail. |
| Card collection | **Stripe Checkout** (redirect flow) | Simplest possible PCI scope (SAQ-A). No Payment Element complexity until we need a custom checkout UX. |
| Auth requirement | **Required at checkout, not before** | Browse + cart work anonymously; we sign-in-or-up the user when they hit "Checkout" so we have a `user_id` for RLS-scoped orders. |
| Cart state | **Cookie-backed (HttpOnly, signed)** | Survives auth and refreshes; client-readable mirror in localStorage for snappy UI updates. |
| Order capture | **Webhook only** (`checkout.session.completed`) | Don't trust the redirect to `/success`. The webhook is the source of truth. |
| DB connection for webhooks | **Service-role (`dbAdmin`)** | Webhooks have no user JWT. RLS would block them. Sig verification is the auth boundary. |
| Idempotency | **Stable key per (user, intent, payload-hash)** | Retries don't double-charge, distinct intents don't collide. |
| Audit log | **Yes, from day one** | Money flows must be reconstructable. RLS-scoped to the user. |
| Currency | **USD, stored as cents (integer)** | Avoid float arithmetic. Multi-currency is v2. |
| Images | **Placeholder URLs (`picsum.photos`) for v0** | No image hosting / upload pipeline until we need it. |

---

## Data model

Final shape after all phases. Phase 0 only ships `products`.

```
products              ← Phase 0: catalog (public read, admin write)
order_drafts          ← Phase 2: cart persistence (optional; can stay in cookies)
orders                ← Phase 4: completed purchases (RLS: buyer-only)
order_items           ← Phase 4: line items (RLS via join to orders)
stripe_events         ← Phase 4: webhook dedup (no RLS, service-role only)
audit_log             ← Phase 4: state-change record (RLS: buyer reads own)
```

### `products` (Phase 0)

```ts
export const products = pgTable("products", {
  id: uuid().primaryKey().defaultRandom(),
  slug: text().notNull().unique(),        // URL identifier, /shop/<slug>
  name: text().notNull(),
  description: text().notNull().default(""),
  imageUrl: text(),
  priceCents: integer().notNull(),
  currency: text().notNull().default("usd"),
  isActive: boolean().notNull().default(true),
  stripePriceId: text(),                  // populated in Phase 3 sync
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  crudPolicy({
    role: authenticatedRole,
    read: sql`${table.isActive}`,
    modify: false,                         // catalog edits go through seed/admin
  }),
  crudPolicy({
    role: anonymousRole,
    read: sql`${table.isActive}`,
    modify: false,
  }),
]).enableRLS();
```

### `orders` + `order_items` (Phase 4)

```ts
export const orders = pgTable("orders", {
  id: uuid().primaryKey().defaultRandom(),
  userId: text().notNull().default(sql`(auth.user_id())`),
  stripeCheckoutSessionId: text().notNull().unique(),
  stripePaymentIntentId: text(),
  status: text().notNull().default("pending"),  // pending|paid|failed|refunded
  totalCents: integer().notNull(),
  currency: text().notNull().default("usd"),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  crudPolicy({
    role: authenticatedRole,
    read: authUid(table.userId),
    modify: false,                         // orders are immutable from user perspective
  }),
  crudPolicy({ role: anonymousRole, read: false, modify: false }),
]).enableRLS();

export const orderItems = pgTable("order_items", {
  id: uuid().primaryKey().defaultRandom(),
  orderId: uuid().notNull().references(() => orders.id, { onDelete: "cascade" }),
  productId: uuid().notNull().references(() => products.id),
  productName: text().notNull(),           // snapshot at purchase
  unitPriceCents: integer().notNull(),     // snapshot
  quantity: integer().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  crudPolicy({
    role: authenticatedRole,
    // RLS via existence on parent order
    read: sql`EXISTS (SELECT 1 FROM ${orders} WHERE ${orders.id} = ${table.orderId} AND ${authUid(orders.userId)})`,
    modify: false,
  }),
  crudPolicy({ role: anonymousRole, read: false, modify: false }),
]).enableRLS();
```

### `stripe_events` + `audit_log` (Phase 4)

```ts
export const stripeEvents = pgTable("stripe_events", {
  id: text().primaryKey(),                 // Stripe event.id — unique constraint = dedup
  type: text().notNull(),
  processedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
// No RLS — only the service-role webhook handler writes/reads here.

export const auditLog = pgTable("audit_log", {
  id: uuid().primaryKey().defaultRandom(),
  userId: text(),                          // nullable for system-driven events
  action: text().notNull(),                // e.g. "order.created", "order.refunded"
  resourceType: text(),
  resourceId: text(),
  beforeState: jsonb(),
  afterState: jsonb(),
  metadata: jsonb(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  crudPolicy({
    role: authenticatedRole,
    read: authUid(table.userId),
    modify: false,                         // writes only via SECURITY DEFINER / dbAdmin
  }),
  crudPolicy({ role: anonymousRole, read: false, modify: false }),
]).enableRLS();
```

`security-reviewer` will check that `audit_log` writes happen for every
state change in payment flows — not just the happy path.

---

## Phases

Each phase is one `/feature` invocation. Lint + tsc + integration tests
pass at every phase boundary.

### Phase 0 — Product catalog grid (start here)

**Goal**: A public `/shop` page rendering a grid of seeded products.
No auth, no cart, no Stripe. Just proves the data path end-to-end.

**Deliverables**:
- `products` table + RLS (public read of active rows).
- Seed script `bun run db:seed:products` that idempotently inserts ~6
  sample products (t-shirt, mug, sticker pack, hoodie, hat, tote — with
  `picsum.photos/seed/<slug>/600/600` placeholder images).
- `src/app/shop/page.tsx` — server component, fetches via Data API
  (anonymous JWT — see open question below), renders a responsive grid
  of `<ProductCard>`.
- `src/app/shop/product-card.tsx` — client component (or server,
  depending on whether we need any interactivity). Image, name, price,
  "View" link.
- Navbar entry: "Shop".
- Integration test `tests/integration/products-rls.test.ts`:
  anonymous can read active products, can NOT read inactive ones, can
  NOT modify any.

**`/feature` prompt to run this phase**:

```
/feature Add a /shop page that renders a grid of products from a new
products table. Public read for both anonymous and authenticated users
(active rows only). Seed ~6 sample products via bun run db:seed:products
using picsum.photos placeholder images. No cart or checkout yet —
this is just the catalog page. Add an integration test confirming
anonymous can read active products but not inactive ones or modify any.
```

**Open questions for Phase 0** (decide before invoking):

1. **Anonymous Data API access?** Currently the Data API client requires
   a JWT, and we don't ship an anonymous one. Two options:
   - **A**: For Phase 0, fetch products via Drizzle on the server
     (server component → `db.select()` from `src/lib/db/`). Bypasses RLS
     since it uses `DATABASE_URL` (admin connection) but the server
     filters `isActive=true` itself. Simplest for v0.
   - **B**: Stand up an anonymous Data API client (`createAuthClient(...,
     { allowAnonymous: true })`) that mints an anonymous JWT, lets the
     RLS policy enforce visibility. Cleaner architecturally but more
     plumbing.

   **Recommendation**: A for Phase 0. Note the anonymous-JWT path as a
   v2 cleanup if/when we want true RLS-from-the-edge behaviour.

### Phase 1 — Product detail pages

**Goal**: Click a `ProductCard` → land on `/shop/<slug>` with full
description, larger image, "Add to Cart" button (button is a stub for
now — we don't have a cart yet).

**Deliverables**:
- `src/app/shop/[slug]/page.tsx` — server component, `notFound()` if
  inactive or missing.
- "Add to Cart" button as a placeholder (logs "TODO" or shows an alert).
- Update product card to link to detail page.
- Extend integration test: detail-page fetch returns expected shape;
  inactive slug 404s.

**`/feature` prompt**:

```
/feature Add product detail pages at /shop/[slug] showing the full
product info from the products table. Click-through from /shop. 404 if
the slug doesn't exist or is_active=false. Include a non-functional
"Add to Cart" button (we'll wire it up in the next phase).
```

### Phase 2 — Cart

**Goal**: Cart works for both anonymous and signed-in users. Click "Add
to Cart" → item appears in a cart drawer / `/cart` page. Quantities
adjustable, items removable.

**Deliverables**:
- Cart state in a signed HttpOnly cookie (decoded on every request) +
  client-side mirror via React context for snappy UI.
- `src/lib/cart/server.ts` — read/write the cart cookie, validate
  product IDs against `products` table, recompute totals server-side
  (never trust client totals).
- `src/lib/cart/client.tsx` — React context provider + `useCart()` hook.
- `src/app/cart/page.tsx` — full cart view with line items, subtotal,
  "Checkout" button (still a stub).
- `<CartDrawer>` accessible from navbar (badge with item count).
- Integration test: add item, modify quantity, remove item — cart cookie
  reflects the changes.

**`/feature` prompt**:

```
/feature Add a shopping cart. State lives in a signed HttpOnly cookie
(server-side authoritative) with a client-side React context mirror.
Cart works for both anonymous and signed-in users. Add /cart page with
line items, quantity controls, subtotal, and a (still non-functional)
Checkout button. Add a CartDrawer accessible from the navbar showing
item count. Server actions for add/update/remove. Recompute totals
server-side from the products table — never trust client totals.
Integration test covering add/update/remove.
```

**Decision to make before Phase 2**:

- **Cart persistence across devices?** A logged-in user's cart could
  also persist in DB (`order_drafts` table). For v0 we keep it
  cookie-only — cart resets when cookie expires or user switches
  devices. Add `order_drafts` in v2 if it's missed.

### Phase 3 — Stripe sync + Checkout

**Goal**: "Checkout" button works. User redirects to Stripe Checkout
(must be signed in first), pays, redirects back to `/checkout/success`.
Order is **not yet captured** in our DB — that's Phase 4.

**Deliverables**:
- `bun add stripe @stripe/stripe-js`.
- Env vars: `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`,
  `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`,
  `NEXT_PUBLIC_APP_URL`.
- `src/lib/payments/stripe.ts` — server SDK init.
- `bun run stripe:sync` — for each active product without a
  `stripePriceId`, create a Stripe Product + Price and persist the ID.
  Idempotent (skip products that already have an ID).
- `src/app/cart/actions.ts` → `createCheckoutSession()`:
  - `await requireSession()` (this is where we force sign-in).
  - Read cart cookie + validate items.
  - Get-or-create the user's Stripe Customer (cache the ID on a new
    `users_meta` table or in `users_sync.raw_json` — see open question).
  - Create checkout session with idempotency key
    `${userId}:checkout:${cartHash}`.
  - `redirect(checkout.url)`.
- `src/app/checkout/success/page.tsx` — "Thanks! Your order is being
  processed." (Order detail comes in Phase 4 once webhook lands.)
- `src/app/checkout/cancel/page.tsx` — "Checkout cancelled." Cart
  preserved.
- `security-reviewer` invoked automatically — must pass before merge.

**`/feature` prompt**:

```
/feature Wire up Stripe Checkout. Add stripe + @stripe/stripe-js,
init the SDK in src/lib/payments/stripe.ts. Add a stripe:sync script
that pushes our active products to Stripe and caches the Price IDs on
the products table. The Checkout button on /cart calls a Server Action
that requires sign-in, builds a Stripe Checkout session with
idempotency, and redirects. Add /checkout/success and /checkout/cancel
landing pages. Don't capture orders yet — that's the next phase.
Mandatory security-reviewer pass.
```

**Decisions to make before Phase 3**:

1. **Stripe Customer ID storage**:
   - **A**: New `users_meta` table (`user_id PK, stripe_customer_id`).
     Clean, separate concern.
   - **B**: Stuff into `users_sync.raw_json` via a custom field. Avoids a
     new table but requires editing JSON in flight.
   - **Recommendation**: A. Tables are cheap.
2. **Where does sign-in happen if user clicks Checkout while
   anonymous?** Two options:
   - **A**: Action redirects to `/auth/sign-in?redirectTo=/cart`. After
     auth, user lands back on cart and clicks Checkout again. Annoying
     but explicit.
   - **B**: Action redirects to `/auth/sign-in?next=checkout`. After
     auth, the sign-in page POSTs to a continuation route that creates
     the checkout session and redirects to Stripe. Slick but more
     plumbing.
   - **Recommendation**: A for Phase 3; upgrade to B in v2.

### Phase 4 — Webhook + orders capture

**Goal**: When Stripe fires `checkout.session.completed`, we insert an
`orders` row + `order_items` rows + an `audit_log` entry. Order status
goes to `paid`. Cart is cleared.

**Deliverables**:
- `orders`, `order_items`, `stripe_events`, `audit_log` tables (schema
  + migration). RLS as defined above.
- `src/lib/db/admin.ts` — service-role connection for webhook writes
  (uses same `DATABASE_URL`; only imported from
  `src/app/api/webhooks/`).
- `src/app/api/webhooks/stripe/route.ts` — POST handler:
  1. Read `req.text()` (raw bytes).
  2. `stripe.webhooks.constructEvent` with `STRIPE_WEBHOOK_SECRET`.
     400 on throw.
  3. Insert into `stripe_events` with unique constraint. If insert
     fails → already processed → return 200.
  4. Dispatch by `event.type`. For `checkout.session.completed`:
     transaction → insert order + order_items + audit log.
  5. Return 200.
- Cart-clear flow: webhook handler stores the cart's session ID with
  the order; the success page reads it on next load and clears the
  cookie. (Avoids needing the webhook to know which user's cookie to
  modify.)
- Local dev workflow documented: `stripe listen --forward-to
  localhost:3000/api/webhooks/stripe`.
- Integration test: end-to-end mock webhook → row appears →
  cross-user RLS check (User B can't read User A's orders).
- `security-reviewer` invoked automatically — must pass before merge.

**`/feature` prompt**:

```
/feature Capture completed Stripe Checkouts as orders via webhook.
Add orders + order_items + stripe_events + audit_log tables (RLS:
buyer reads own orders only, no anonymous access, no user-side modify;
audit_log readable by owner). Service-role db connection in
src/lib/db/admin.ts (only imported from webhook handlers). Webhook at
/api/webhooks/stripe verifies signature, dedups by event ID, and on
checkout.session.completed inserts order + items + audit row in a
transaction. Document the `stripe listen` workflow. Integration test
covering signed webhook → order row → cross-user RLS isolation.
Mandatory security-reviewer pass.
```

### Phase 5 — Order history

**Goal**: Signed-in user has `/account/orders` listing their orders;
click through to `/account/orders/[id]` for detail. RLS does the work.

**Deliverables**:
- `src/app/account/orders/page.tsx` — server component, `requireSession`,
  fetches via Data API (RLS scopes automatically).
- `src/app/account/orders/[id]/page.tsx` — order detail with line
  items.
- "Order history" link in the `UserButton` dropdown (or in navbar
  when signed in).
- Integration test extending the Phase 4 test: User A sees own order;
  User B sees nothing; both queries succeed (RLS filters, doesn't
  error).

**`/feature` prompt**:

```
/feature Add /account/orders (list) and /account/orders/[id] (detail)
pages. RLS on the orders table already scopes to the buyer; the page
just fetches via Data API and renders. Link from the UserButton
dropdown. Extend the orders integration test: User A's history shows
their order, User B sees nothing.
```

---

## Reference: full project shape after all phases

```
src/
├── app/
│   ├── shop/                          # Phase 0–1
│   │   ├── page.tsx
│   │   ├── product-card.tsx
│   │   └── [slug]/page.tsx
│   ├── cart/                          # Phase 2–3
│   │   ├── page.tsx
│   │   └── actions.ts
│   ├── checkout/                      # Phase 3
│   │   ├── success/page.tsx
│   │   └── cancel/page.tsx
│   ├── account/orders/                # Phase 5
│   │   ├── page.tsx
│   │   └── [id]/page.tsx
│   └── api/webhooks/stripe/route.ts   # Phase 4
├── lib/
│   ├── cart/                          # Phase 2
│   │   ├── server.ts
│   │   └── client.tsx
│   ├── payments/                      # Phase 3+
│   │   ├── stripe.ts
│   │   └── sync.ts
│   └── db/
│       ├── schema.ts (extended)
│       └── admin.ts                   # Phase 4 (service role)
└── components/
    ├── cart-drawer.tsx                # Phase 2
    └── ...
```

---

## Open decisions to make before we start Phase 0

(Subset of the above, surfaced for one place to push back.)

1. **Anonymous Data API client (Phase 0)**: A — Drizzle-on-server for
   v0; defer anonymous-JWT plumbing to v2. *Recommended.*
2. **Cart device-sync (Phase 2)**: cookie-only for v0; defer
   `order_drafts` table to v2. *Recommended.*
3. **Stripe Customer ID storage (Phase 3)**: new `users_meta` table.
   *Recommended.*
4. **Sign-in flow when clicking Checkout while anonymous (Phase 3)**:
   simple `?redirectTo=/cart` for v0; slick continuation for v2.
   *Recommended.*

If you're good with all four recommendations, we're ready to invoke
Phase 0.

---

## /feature prompts cheatsheet (copy-paste)

```
# Phase 0 — Product catalog grid
/feature Add a /shop page that renders a grid of products from a new
products table. Public read for both anonymous and authenticated users
(active rows only). Seed ~6 sample products via bun run db:seed:products
using picsum.photos placeholder images. No cart or checkout yet — this
is just the catalog page. Add an integration test confirming anonymous
can read active products but not inactive ones or modify any.

# Phase 1 — Product detail pages
/feature Add product detail pages at /shop/[slug] showing the full
product info from the products table. Click-through from /shop. 404 if
the slug doesn't exist or is_active=false. Include a non-functional
"Add to Cart" button (we'll wire it up in the next phase).

# Phase 2 — Cart
/feature Add a shopping cart. State lives in a signed HttpOnly cookie
(server-side authoritative) with a client-side React context mirror.
Works for both anonymous and signed-in users. Add /cart page with line
items, quantity controls, subtotal, and a (still non-functional)
Checkout button. Add a CartDrawer accessible from navbar showing item
count. Server actions for add/update/remove. Recompute totals
server-side from the products table. Integration test covers
add/update/remove.

# Phase 3 — Stripe sync + Checkout
/feature Wire up Stripe Checkout. Add stripe + @stripe/stripe-js, init
the SDK in src/lib/payments/stripe.ts. Add a stripe:sync script that
pushes our active products to Stripe and caches the Price IDs on the
products table. The Checkout button on /cart calls a Server Action
that requires sign-in, builds a Stripe Checkout session with
idempotency, and redirects. Add /checkout/success and /checkout/cancel
landing pages. Don't capture orders yet — that's the next phase.
Mandatory security-reviewer pass.

# Phase 4 — Webhook + orders capture
/feature Capture completed Stripe Checkouts as orders via webhook.
Add orders + order_items + stripe_events + audit_log tables (RLS:
buyer reads own orders only, no anonymous access, no user-side modify;
audit_log readable by owner). Service-role db connection in
src/lib/db/admin.ts (only imported from webhook handlers). Webhook at
/api/webhooks/stripe verifies signature, dedups by event ID, and on
checkout.session.completed inserts order + items + audit row in a
transaction. Document the `stripe listen` workflow. Integration test
covering signed webhook → order row → cross-user RLS isolation.
Mandatory security-reviewer pass.

# Phase 5 — Order history
/feature Add /account/orders (list) and /account/orders/[id] (detail)
pages. RLS on the orders table already scopes to the buyer; the page
just fetches via Data API and renders. Link from the UserButton
dropdown. Extend the orders integration test: User A's history shows
their order, User B sees nothing.
```

---

## TL;DR

Five phases, one `/feature` prompt each, ship-able incrementally:
catalog → detail → cart → checkout → webhook+orders → history. RLS at
the boundary on every user-owned table. `security-reviewer` mandatory
on Phase 3 and Phase 4. Card data never touches our servers (Stripe
Checkout redirect). Phase 0 is the smallest possible thing — a public
products grid with seeded data — to prove the data path works before
we layer on payments.
