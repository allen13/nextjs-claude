# nextjs-claude

A Next.js 16 + Neon starter wired up to **ship features end-to-end with Claude Code**. The stack is small and modern; the value-add is the agentic infrastructure on top — folder-scoped context, layered specialist subagents, slash commands, and hooks — that turn "build a feature" into roughly one prompt instead of fifteen.

```
Stack:    Next.js 16 (App Router) · React 19 · Bun · Biome 2 · TypeScript strict
UI:       Tailwind v4 (@theme inline, OKLCH) · shadcn/ui
Data:     Neon Postgres · Neon Auth · Neon Data API · Drizzle ORM (with RLS helpers)
Tests:    bun:test (cookie-jar HTTP integration suite)
Payments: Stripe (planned — see "What's next")
```

---

## Why this repo exists

Most starters give you a runnable app. This one gives you that **plus** a Claude Code agentic environment that's been tuned over a real feature build. Everything from the folder layout to the hooks is shaped so a fresh "add an X resource" prompt produces working, RLS-protected, type-checked, lint-clean code on the first round.

If you're doing greenfield work on this stack, every conversation should feel like:

```
You:    /feature Add a "tasks" resource with title, due date, priority…
Claude: <decomposes, delegates to db/backend/frontend specialists, runs
         lint+tsc+integration tests, returns a summary with file diffs>
You:    bun run db:migrate && open http://localhost:3000/tasks
```

The rest of this README explains how that works and how to bend it to your needs.

---

## Quick start

```sh
# 1. Clone & install
git clone <this repo> && cd nextjs-claude
bun install

# 2. Set up Neon
#    a. Create a Neon project, enable Auth + Data API
#    b. Copy connection details into .env.local (use .example.env.local as template)
#    c. NEON_AUTH_BASE_URL must include /<db>/auth path suffix — see src/lib/auth/CLAUDE.md
cp .example.env.local .env.local && $EDITOR .env.local

# 3. Migrate the schema
bun run db:generate    # produces drizzle/000X_*.sql
bun run db:migrate     # applies to Neon

# 4. Run
bun dev                # http://localhost:3000
```

### Useful scripts

| Script | What |
|---|---|
| `bun dev` | Start Next.js dev server on :3000 |
| `bun run build` / `bun start` | Production build / serve |
| `bun run lint` / `bun run format` | Biome check / format |
| `bun test` | Unit tests (integration suite skipped by default) |
| `bun run test:integration` | Integration suite — needs `bun dev` running |
| `bun run db:generate` / `db:migrate` / `db:push` / `db:studio` | Drizzle workflow |

---

## How Claude Code accelerates work here

This is what's different from a vanilla `create-next-app` repo. Each section below names the Claude Code feature, what we used it for, and **how it helps you ship faster**.

### 1. Layered specialist subagents

Claude Code subagents are **isolated context windows** the main agent can spawn. Each gets its own system prompt and tool subset. We've defined five:

| Agent | Model | Owns | Strengths |
|---|---|---|---|
| `feature-router` | Opus | Decomposing features, sequencing work, verification | Holistic view — the only agent with the full project map |
| `db-engineer` | Sonnet | `src/lib/db/`, `src/lib/data-api/`, `drizzle/` | Schema design, RLS policies, migrations |
| `backend-engineer` | Sonnet | `src/app/`, `src/middleware.ts`, `src/lib/auth/`, `tests/integration/` | Routes, Server Actions, session lifecycle |
| `frontend-engineer` | Sonnet | `src/components/`, client `.tsx`, `src/app/globals.css` | React 19, Tailwind v4, shadcn |
| `payments-engineer` | Sonnet | `src/lib/payments/`, `src/app/api/webhooks/` | Stripe SDK, idempotency, webhook safety |
| `security-reviewer` | Opus | Read-only audits | Catches missing auth checks, RLS gaps, key leakage |

Each agent's full instructions live in [`.claude/agents/`](.claude/agents/). They include the **gotchas we hit while building this stack** so you don't re-discover them — e.g. the `@neondatabase/auth@0.3.0-beta` middleware bug that made every Server Action POST 404 on protected routes, or that Neon's `NEON_AUTH_BASE_URL` needs an undocumented `/<db>/auth` path suffix.

**Why this matters**: a single agent doing a "build a feature" task pulls 25–40k tokens of context (every CLAUDE.md, every helper). A specialist sees ~5k of just-its-layer context. Same total work, but each branch stays accurate and fast.

### 2. The `/feature` slash command

[`.claude/commands/feature.md`](.claude/commands/feature.md) is a single command:

```
/feature Add a "tasks" resource with title, due date, priority,
and RLS-scoped assignment. Notes-style page at /tasks.
```

This spawns `feature-router`, which:

1. Reads the project map (embedded in its own body — costs nothing on routine turns)
2. Decomposes into per-layer tasks
3. Spawns specialists in the right order (db → backend → frontend, with `security-reviewer` after any payments work)
4. Runs `bun run lint`, `bunx tsc --noEmit`, `bun run test:integration`
5. Loops back to specialists if anything fails
6. Returns a 1-paragraph human summary + file diff list

**Why this matters**: cross-layer work is one prompt instead of fifteen. The router holds the whole-feature understanding; specialists stay focused.

### 3. Folder-scoped CLAUDE.md files

Claude Code auto-loads any `CLAUDE.md` it finds in a folder when an agent reads/edits files there. We use this for **per-layer rulebooks**:

```
src/lib/db/CLAUDE.md          → RLS recipe, drizzle quirks (loaded only when editing db code)
src/lib/auth/CLAUDE.md        → middleware bug + requireSession() workaround
src/lib/data-api/CLAUDE.md    → JWT comes from auth.token() (NOT getAccessToken)
src/app/CLAUDE.md             → force-dynamic rule, server-action wrap pattern
src/app/api/CLAUDE.md         → webhook handler safety rules
src/components/CLAUDE.md      → useTransition for non-form actions
src/components/ui/CLAUDE.md   → shadcn-cli managed; don't hand-edit
tests/integration/CLAUDE.md   → opt-in env gate, cookie jar pattern
```

Cross-layer references use **owner-plus-pointer**: the owning folder has the full content, consumer folders add a one-line "see X" pointer. Single source of truth, ~50-token cost per pointer.

**Why this matters**: when Claude restyles a button, the Drizzle migration gotchas don't load. When it writes a migration, the Tailwind v4 quirks don't load. Each agent sees a tight, relevant context.

### 4. Hooks (`.claude/hooks/`)

Shell scripts wired up via [`.claude/settings.json`](.claude/settings.json). They run automatically at lifecycle events and act as guardrails — no LLM round-trip needed.

| Hook | Event | What it does |
|---|---|---|
| [`session-start.sh`](.claude/hooks/session-start.sh) | SessionStart | Injects routes + project metadata + current build errors as `additionalContext`. Warns if `STRIPE_SECRET_KEY` is a live key. |
| [`preflight.sh`](.claude/hooks/preflight.sh) | UserPromptSubmit | Curls dev-server `get_errors`; injects only when non-empty (zero context cost on clean runs). |
| [`lint.sh`](.claude/hooks/lint.sh) | PostToolUse (Edit/Write/MultiEdit) | Runs Biome on the touched file plus `tsc --noEmit` on `.ts`/`.tsx`. **Blocks** if either fails. |
| [`test.sh`](.claude/hooks/test.sh) | Stop | Runs `bun test`, smoke-checks dev server, curls dev-server errors. Blocks only on real failures. |

**Why this matters**: bad code never makes it to your editor. The agent sees a lint failure as a blocking error and self-corrects in the same turn instead of you catching it on review. Cheaper than asking the model to "remember" to run lint.

### 5. MCP servers (`.mcp.json`)

Two MCP servers wired up out-of-the-box:

- **`next-devtools`** (lazy-loaded) — gives Claude direct access to dev-server state: routes, errors, page metadata. Hooks use it via `curl /_next/mcp` to skip an LLM round-trip; agents call it via `mcp__next-devtools__nextjs_call` for richer queries. Crucially also provides `nextjs_docs` for version-matched Next.js docs (avoids the "trained on Next.js 14, you're on 16" problem).
- **`Claude_Preview`** — browser automation. Lets Claude take screenshots, click, fill forms, read console logs. We used this to drive the end-to-end auth + RLS verification — no Playwright, no manual tabbing.

### 6. Settings (`.claude/settings.json`)

Just the hook wiring. Local overrides go in `.claude/settings.local.json` (gitignored).

### 7. Launch config (`.claude/launch.json`)

Tells the `Claude_Preview` MCP how to start the dev server. The Stop hook also reads this to know which ports to smoke-check.

---

## The integration test pattern

Most starters punt on tests. We have a real one: [`tests/integration/notes-rls.test.ts`](tests/integration/notes-rls.test.ts) covers the full sign-up → JWT → RLS-scoped insert/read flow using a cookie-jar `fetch` against the running dev server.

```sh
bun dev                       # one terminal
bun run test:integration      # another terminal — 10 tests, ~3.6s
```

The suite is **opt-in** via `RUN_INTEGRATION=1` so the Stop-hook `bun test` doesn't pollute your Neon Auth user table on every assistant turn. See [`tests/integration/CLAUDE.md`](tests/integration/CLAUDE.md) for the conventions.

When you add a new RLS-protected resource, the `feature-router` will automatically extend this suite with a similar test for it.

---

## File structure

```
.
├── .claude/
│   ├── agents/                # Specialist + router subagent definitions
│   │   ├── feature-router.md
│   │   ├── db-engineer.md
│   │   ├── backend-engineer.md
│   │   ├── frontend-engineer.md
│   │   ├── payments-engineer.md
│   │   └── security-reviewer.md
│   ├── commands/
│   │   └── feature.md         # /feature slash command
│   ├── hooks/                 # Lifecycle shell hooks
│   ├── launch.json            # Dev server config for Claude_Preview MCP
│   └── settings.json          # Hook wiring
├── .mcp.json                  # MCP server config
├── CLAUDE.md                  # Project-wide context (loaded every turn)
├── DESIGN.md                  # Architecture rationale + decisions
├── drizzle/                   # Generated migrations
├── drizzle.config.ts
├── src/
│   ├── app/
│   │   ├── CLAUDE.md          # App Router conventions
│   │   ├── api/
│   │   │   ├── CLAUDE.md      # Auth proxy + webhook rules
│   │   │   └── auth/[...path]/route.ts
│   │   ├── auth/[pathname]/page.tsx   # Sign-in/up via @neondatabase/auth-ui
│   │   ├── notes/             # Reference RLS-protected feature
│   │   └── layout.tsx, page.tsx, ...
│   ├── components/
│   │   ├── CLAUDE.md
│   │   ├── ui/                # shadcn primitives (don't hand-edit)
│   │   ├── providers/
│   │   └── navbar.tsx
│   ├── lib/
│   │   ├── auth/
│   │   │   ├── CLAUDE.md      # Middleware bug + requireSession
│   │   │   ├── server.ts, client.ts, require-session.ts
│   │   ├── data-api/
│   │   │   ├── CLAUDE.md
│   │   │   ├── server.ts, client.ts
│   │   └── db/
│   │       ├── CLAUDE.md
│   │       ├── schema.ts, index.ts
│   └── middleware.ts          # Neon Auth middleware (GET-only routes — see CLAUDE.md)
└── tests/
    └── integration/
        ├── CLAUDE.md
        ├── helpers.ts, env.ts
        └── notes-rls.test.ts
```

---

## What's next

The next big addition is **Stripe + e-commerce**. The infrastructure for it is already in place:

- `payments-engineer` subagent owns the Stripe SDK, webhooks, idempotency.
- `security-reviewer` subagent (Opus) auto-invoked by `feature-router` after any payments-touching feature.
- Webhook handler conventions documented in [`src/app/api/CLAUDE.md`](src/app/api/CLAUDE.md).
- SessionStart hook already warns on live Stripe keys.

When you're ready, `/feature Add Stripe checkout for the cart` should kick off the full multi-agent build.

---

## Bring your own conventions

If you fork this and your stack is different, the abstraction is reusable:

- **Different DB?** Replace `db-engineer`'s body. The pattern (one specialist per concern, owner-plus-pointer for cross-references) generalizes.
- **Different auth?** Same — rewrite `src/lib/auth/CLAUDE.md` and the agent body that points to it.
- **Different test runner?** Update `backend-engineer`'s integration-test section and the Stop hook.

[`DESIGN.md`](DESIGN.md) walks through every decision, the open questions we considered, and what we picked and why. It's the document you want when you're trying to extend this scaffolding to a new stack.

---

## Credits

Stack:
- [Next.js 16](https://nextjs.org), [React 19](https://react.dev)
- [Bun](https://bun.sh), [Biome](https://biomejs.dev)
- [Neon](https://neon.com), [Drizzle](https://orm.drizzle.team)
- [Tailwind v4](https://tailwindcss.com), [shadcn/ui](https://ui.shadcn.com)
- [@neondatabase/auth-ui](https://github.com/neondatabase/neon-js/tree/main/packages/auth-ui) (Better Auth UI port)

Agentic infrastructure:
- [Claude Code](https://claude.com/claude-code) (subagents, slash commands, hooks, MCP)
