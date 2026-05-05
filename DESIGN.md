# DESIGN: Layered subagent architecture for context-efficient feature work

> Status: **proposal, decisions ironed out, ready to implement in phases.**
> Open questions from the prior draft are now resolved (see **Decisions
> made** at the bottom). We'll learn how well each pick works in practice
> and revise from there.

## Goals

1. **Context efficiency**. Each turn should only load what's relevant to the
   layer being touched. The Neon middleware-bug warning shouldn't burn tokens
   when Claude is restyling a button. The Tailwind v4 quirks shouldn't burn
   tokens when Claude is writing a Drizzle migration.
2. **Holistic feature understanding**. Most "real" features cross every layer
   (schema → server route → server action → client wiring → styles). One agent
   needs to see the whole shape; specialists need to see only their slice.
3. **Tunable per-layer**. Different layers reward different model sizes,
   tool subsets, and prompt budgets. We want explicit knobs.
4. **Claude agent teams as the delivery vehicle, agents as the safety net**.
   Teams give us a named bundle addressable via `/feature`. Agents stay
   independently invokable so the architecture survives if the teams API
   shifts.

The wins we're chasing: a "build a `tasks` feature" prompt should produce a
working RLS-protected end-to-end implementation in one round, with each
specialist seeing only its own ~5–10K tokens of context instead of one main
agent juggling 50K+.

---

## The three layers + a router

```
                ┌─────────────────────────────────────┐
                │  feature-router  (Opus, planning)   │
                │   • holds the project map           │
                │   • decomposes the feature          │
                │   • sequences specialists           │
                │   • runs verification + synthesizes │
                └────────┬─────────┬──────────┬───────┘
                         │         │          │
              ┌──────────▼──┐ ┌────▼─────┐ ┌──▼───────────┐
              │ db-engineer │ │ backend- │ │ frontend-    │
              │             │ │ engineer │ │ engineer     │
              │ Sonnet      │ │ Sonnet   │ │ Sonnet       │
              │             │ │          │ │              │
              │ schema, RLS,│ │ App      │ │ React 19     │
              │ migrations, │ │ routes,  │ │ client+CSS:  │
              │ data API    │ │ proxy/   │ │ components,  │
              │ client      │ │ middlew, │ │ forms, state,│
              │             │ │ actions, │ │ nav, shadcn, │
              │             │ │ session, │ │ tailwind v4, │
              │             │ │ tests    │ │ theme tokens │
              └─────────────┘ └──────────┘ └──────────────┘
```

### Why these three layers?

- **db** is its own world: SQL, RLS policies, migration safety. Knowing
  React doesn't help; knowing Tailwind hurts (noise).
- **backend** owns the *server* side of Next.js: route handlers, the
  proxy/middleware boundary, Server Actions, session handling, and the
  integration tests that drive them via HTTP. Same agent for `/api/auth/*`
  and `app/notes/actions.ts` because both reason about request lifecycle.
- **frontend** owns *everything the client sees*: interactive components,
  forms, navigation, state, **plus** the CSS and shadcn surface. We
  considered splitting design into a separate Haiku agent but the seam
  between "behavior" and "look" is too blurry — design needs to know
  component state to style loading/error/empty correctly, and frontend
  needs theme tokens to write conditional classes. One Sonnet agent owns
  `.tsx` files and `globals.css` end-to-end. The router can pin specific
  pure-styling tasks to Haiku via per-task model overrides.

### Why a router on top?

Most features cross all three layers in a specific order. The router:
- Reads the feature request, holds the project map (in its body — only
  loaded when the router runs)
- Drafts a per-layer task list and execution order (db → backend →
  frontend is the typical sequence; some can parallelize)
- Spawns specialists with **only the slice they need** (file paths, the
  relevant schema, the relevant route — never the whole codebase)
- Collects results, runs `bun run lint` / `bunx tsc --noEmit` /
  `bun run test:integration` for verification, writes the human-readable
  summary

The router's context budget is the project map + the feature ask + each
specialist's compact return — not the implementation details.

---

## When to skip the router

The router is for cross-layer feature work. **Default to the main agent
(no router, no specialists)** for:

- Single-question reads ("what does this function do?")
- One-file edits (rename a variable, fix a typo, tweak a className)
- Dependency bumps and lockfile work
- Reading existing code to answer a design question

Specialists can still be invoked directly via `Agent({subagent_type:
"db-engineer", ...})` when the work is contained to one layer but
non-trivial — e.g. "rewrite the RLS policy on `notes` to allow team
sharing". You opt in to focus when you want it; you don't pay the
coordination cost when you don't.

`/feature <description>` is the explicit "use the team" invocation.

---

## Concrete agent definitions

Files live under `.claude/agents/<name>.md` with YAML frontmatter + a
markdown body. Sketches below show the *shape*; we'll refine the prose
when we land the implementation.

### `.claude/agents/feature-router.md`

```yaml
---
name: feature-router
description: |
  Use for any non-trivial feature request that touches more than one
  layer (schema + UI, route + form, etc.). Invoke explicitly via
  /feature, or proactively when the user describes a multi-layer
  change. Decomposes the work, delegates to db/backend/frontend
  specialists, runs verification, then synthesizes the result.
model: opus
tools: [Agent, Read, Bash, Grep]
---
```

Body covers:
- **The project map** (lives here, not in root CLAUDE.md, so it only
  loads when the router runs):
  - Stack: Next.js 16 App Router, React 19, Bun, Biome 2, Tailwind v4,
    shadcn/ui, TypeScript strict, `@/*` → `./src/*`.
  - Persistence: Neon Postgres + Neon Auth + Neon Data API; Drizzle
    with `drizzle-orm/neon` RLS helpers.
  - Layer boundaries: db (`src/lib/db/`, `src/lib/data-api/`,
    `drizzle/`), backend (`src/app/`, `src/middleware.ts`,
    `src/lib/auth/`, `tests/integration/`), frontend
    (`src/components/`, `.tsx` files in routes, `src/app/globals.css`).
  - Standard feature shape: schema → migration → page +
    `requireSession()` → Server Actions with Data API → client row +
    interactions → integration test extending `notes-rls.test.ts`.
- Decomposition heuristics: which layers are typically needed for
  which shape of feature.
- Sequencing rules: db usually first (others depend on the schema);
  frontend usually last; tests can run in parallel with implementation.
- Briefing rules: pass file paths and constraints, not file contents.
  Let specialists Read what they need.
- Verification: at the end, run `bun run lint`, `bunx tsc --noEmit`,
  and `bun run test:integration` if the feature touched data flow.
  Block the synthesis if any fail; loop back to the relevant
  specialist with the failure output.

### `.claude/agents/db-engineer.md`

```yaml
---
name: db-engineer
description: |
  Use for Drizzle schema changes, Neon RLS policies, migrations, Data
  API client work, and anything under src/lib/db/, src/lib/data-api/,
  drizzle/, drizzle.config.ts. Triggers on user mentions of "schema",
  "migration", "RLS", "row-level security", "Neon", "drizzle".
model: sonnet
tools: [Read, Edit, Write, Bash, Grep]
---
```

Body covers:
- The `crudPolicy` / `authenticatedRole` / `anonymousRole` / `authUid`
  pattern (full template).
- Why we don't re-export `usersSync`.
- `auth.token()` (not `getAccessToken()`) for Data API JWTs.
- Migration workflow: `db:generate` → review SQL → `db:migrate`. Silent
  failure modes; use `db:push` to see real diffs (TTY required) or
  `db:pull` to introspect.
- The `auth.user_id()` SQL default for `userId`.
- **Pointer**: "Auth context comes via `requireSession()` — see
  `src/lib/auth/CLAUDE.md` if you need to understand how the JWT gets
  there."

### `.claude/agents/backend-engineer.md`

```yaml
---
name: backend-engineer
description: |
  Use for Next.js server-side work: App Router pages, route handlers,
  Server Actions, the proxy/middleware boundary, session handling,
  API integration, and the integration tests that exercise it. Owns
  src/app/**/page.tsx (server bits), src/app/**/actions.ts,
  src/app/api/, src/middleware.ts (or proxy.ts), src/lib/auth/, and
  tests/integration/. Triggers on "route", "action", "middleware",
  "session", "auth", "API", "integration test".
model: sonnet
tools: [Read, Edit, Write, Bash, Grep]
---
```

Body covers:
- The middleware POST bug in `@neondatabase/auth@0.3.0-beta`. Use
  `requireSession()` from `src/lib/auth/require-session.ts` at the top
  of every protected page and Server Action. **Do not** add
  POST-accepting routes to the `auth.middleware` matcher.
- `export const dynamic = "force-dynamic"` on any page that calls
  `auth.getSession()` or `requireSession()`.
- Server Action return types — wrap if necessary so the form action
  prop accepts them (`Promise<void>` constraint).
- `revalidatePath()` after every mutation.
- Integration test pattern: opt-in via `RUN_INTEGRATION=1`,
  `describe.skipIf(!RUN)`, cookie-jar fetch via `tests/integration/helpers.ts`.
- **Pointer**: "Schema changes go to db-engineer; client interactions
  go to frontend-engineer."

### `.claude/agents/frontend-engineer.md`

```yaml
---
name: frontend-engineer
description: |
  Use for React 19 client work and visual concerns: client components,
  forms, useTransition / useFormStatus / useActionState, navigation,
  client state, Tailwind v4 classes, shadcn/ui composition, theme
  tokens, responsive breakpoints, accessibility. Owns
  src/components/, .tsx files inside route folders, and
  src/app/globals.css. Triggers on "form", "client", "interactive",
  "navigation", "state", "style", "theme", "responsive", "shadcn",
  "tailwind", "color", "layout".
model: sonnet
tools: [Read, Edit, Write, Bash, Grep]
---
```

Body covers:
- Provider stack: `NeonAuthProvider` already wraps the app; don't
  re-wrap.
- `useTransition` for action invocations from non-form interactions
  (delete, toggle).
- Client navigation via `router.push` / `router.refresh` after
  mutations.
- `SignedIn` / `SignedOut` from `@neondatabase/auth-ui` for
  conditional rendering.
- Tailwind v4 syntax: `@import "tailwindcss"`, `@theme inline`, OKLCH
  tokens, `--primary` / `--secondary` / etc. token pairs with
  dark-mode parity.
- `@neondatabase/auth-ui/tailwind` is already imported; don't
  re-import.
- `<html suppressHydrationWarning>` is required (next-themes side
  effect).
- shadcn-cli usage when a new primitive is needed.
- **Pointer**: "Server-side bits (page.tsx data fetching, actions.ts)
  go to backend-engineer."

---

## Folder `CLAUDE.md` ownership

Folder docs auto-load when an agent reads/edits files in that folder.
Keep them tight; they're the per-layer rulebook each specialist sees.

| Folder                      | Owner agent          | Contents (one-line each)                                    |
|-----------------------------|----------------------|-------------------------------------------------------------|
| `src/lib/db/`               | db-engineer          | RLS recipe, schema conventions, drizzle quirks              |
| `src/lib/data-api/`         | db-engineer          | Server vs browser client, JWT source                        |
| `src/lib/auth/`             | backend-engineer     | Middleware bug + `requireSession()` workaround              |
| `src/app/`                  | backend-engineer     | App Router conventions, `force-dynamic` rule                |
| `src/app/api/`              | backend-engineer     | Auth proxy handler shape; don't add other routes here       |
| `tests/integration/`        | backend-engineer     | Cookie jar pattern, opt-in env gate, test naming            |
| `src/components/`           | frontend-engineer    | Client component patterns, navbar conventions               |
| `src/components/ui/`        | frontend-engineer    | shadcn ownership, don't hand-edit primitives                |
| `src/app/globals.css`       | frontend-engineer    | Theme tokens, dark-mode parity, OKLCH                       |

Cross-layer references are **owner-plus-pointer**: the owner's CLAUDE.md
holds the full content; consumer CLAUDE.mds add a one-line pointer
("Auth context comes via `requireSession()` — see `src/lib/auth/CLAUDE.md`").
The pointer adds ~50 tokens to the consumer's docs but lets the agent
fetch the full context only if the work actually touches it.

**Root `CLAUDE.md`** stays small — same content as today, plus a one-line
pointer to `/feature` for multi-layer work. The detailed project map
moves into `feature-router.md`'s body.

---

## Team configuration

**Important finding during implementation**: Claude Code's agent teams are
created at runtime by the lead via natural language — there is **no
pre-authored `.claude/teams/<name>.md` config format**. The
`CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS` flag enables teammate-to-teammate
messaging, but the bundle isn't declared in the repo.

So we **don't ship a team config file**. Instead:

- `/feature <description>` (the slash command) instructs the main agent
  to spawn `feature-router` via the regular `Agent` tool with
  `subagent_type: "feature-router"`.
- `feature-router` then spawns `db-engineer` / `backend-engineer` /
  `frontend-engineer` via the same `Agent` tool (it has Agent in its
  tool list).
- Each specialist runs as an isolated subagent (no inter-teammate
  messaging in this version).

This is functionally what we wanted — context isolation per specialist,
holistic synthesis at the router. We just achieve it through nested
`Agent` calls, not through a team config.

If we later need teammates to message each other directly (e.g. backend
asks frontend "what shape should this prop be?"), revisit experimental
teams — but for the standard feature shape, sequential delegation through
the router is enough.

---

## The one slash command we need

### `.claude/commands/feature.md`

```md
---
description: Build a multi-layer feature using the feature-team.
argument-hint: <one-paragraph feature description>
---

Spawn the feature-team with this brief. The router will decompose,
delegate, and synthesize.

Brief: {{ARGS}}
```

Usage:

```
/feature Add a "tasks" resource with title, due date, priority, and
RLS-scoped assignment. Notes-style page at /tasks. Reuse the existing
auth + Data API plumbing.
```

That's it. The router routes; we don't need feature-specific commands.

---

## Walkthrough: "build a tasks feature"

Concretely, with rough token estimates:

1. **User**: `/feature Add a "tasks" resource ...` (~50 tokens)
2. **Router** (Opus) loads:
   - Root `CLAUDE.md` (~500 tok)
   - Its own body with the project map (~1.5k tok)
   - Reads `src/app/notes/page.tsx` to confirm the existing pattern (~500 tok)
   - Reads `src/lib/db/schema.ts` for the RLS template (~300 tok)
   - **Total router context: ~3k tok.** Drafts a three-step plan.
3. **db-engineer** (Sonnet) spawned with:
   - "Add a `tasks` table: title (text, required), due date
     (timestamptz), priority (enum low/med/high), assignee_id (text,
     defaults `auth.user_id()`). RLS: owner read+modify, anonymous
     none."
   - Auto-loads `src/lib/db/CLAUDE.md` (~600 tok).
   - Edits `src/lib/db/schema.ts`, runs `bun run db:generate`, returns
     the migration filename + SQL summary.
   - **Branch context: ~3k tok.**
4. **backend-engineer** (Sonnet) spawned with:
   - "Use the `tasks` schema just added. Build `src/app/tasks/page.tsx`
     and `actions.ts` modeled on `notes/`. Wire `requireSession()` and
     the Data API client. Add `tasks-rls.test.ts` mirroring the notes
     test."
   - Auto-loads `src/lib/auth/CLAUDE.md` + `src/app/CLAUDE.md` +
     `tests/integration/CLAUDE.md` (~1.2k tok).
   - Edits new files, runs lint/tsc, returns summary.
   - **Branch context: ~5k tok.**
5. **frontend-engineer** (Sonnet) spawned with:
   - "Build `src/app/tasks/task-row.tsx` with delete + priority badge.
     Mirror `notes/note-row.tsx`. Add 'Tasks' to navbar. Style
     consistent with notes; add a colored priority badge
     (red/yellow/green for high/med/low)."
   - Auto-loads `src/components/CLAUDE.md` + `src/app/globals.css`
     rules.
   - Edits + verifies.
   - **Branch context: ~4k tok.**
6. **Router** runs `bun run lint`, `bunx tsc --noEmit`,
   `bun run test:integration`. All green. Synthesizes:
   "Schema migrated, page live at /tasks, navbar updated, integration
   test passing. Run `bun run db:migrate` then visit /tasks."

Compared to single-agent execution where the same agent would have
needed every CLAUDE.md + recipe + gotcha in one window (~25–40k tok),
the team flow keeps each branch under ~5k. **Router peaks around 3k +
the synthesis tokens at the end; specialists peak at 5k each.** Total
work-token spend is similar (you're paying for the same operations
across more agents), but the *concurrent context window* per agent
stays small — that's what makes the agents accurate and fast.

---

## Model + tool assignments

| Agent              | Model  | Tools                                | Why                                                                 |
|--------------------|--------|--------------------------------------|---------------------------------------------------------------------|
| feature-router     | opus   | Agent, Read, Bash, Grep              | Plans, doesn't write. Best reasoning per token. Bash for verification. |
| db-engineer        | sonnet | Read, Edit, Write, Bash, Grep        | SQL + RLS reasoning rewards capability; bounded scope.              |
| backend-engineer   | sonnet | Read, Edit, Write, Bash, Grep        | Next.js 16 quirks + auth lifecycle warrant capability.              |
| frontend-engineer  | sonnet | Read, Edit, Write, Bash, Grep        | React 19 + Tailwind v4 both still moving; Sonnet handles new APIs.  |

All knobs tunable in the agent frontmatter; router can override
per-task (e.g., `Agent({subagent_type: "frontend-engineer", model:
"haiku"})` for a pure-styling tweak that doesn't need full Sonnet).

**Tools deliberately omitted** for specialists: ExitPlanMode (don't
enter plan mode mid-task), Agent (only the router spawns), most MCP
servers (specialists pull them in via ToolSearch when needed).

**Specialists CAN Read anything** (cross-layer file inspection is
common and fine). They should only **Edit/Write** files in their
declared ownership. Enforcement is by convention + the folder
CLAUDE.mds telling each agent "if you're editing this file and you're
not the X agent, hand it back to the router." We don't add a
PreToolUse hook for this — file-path regexes misfire on legit
cross-cutting work, and we'd rather catch ownership violations in
review than block them mechanically.

---

## Decisions made (formerly open questions)

These are picks we'll run with and revisit if they don't pan out.

1. **Cross-layer knowledge → owner-plus-pointer.** Owner's CLAUDE.md
   has the full content; consumers add a one-line pointer. Single
   source of truth, cheap to maintain.
2. **Frontend + design merged into one `frontend-engineer` (Sonnet).**
   The seam is too blurry to split cleanly. Per-task model overrides
   handle the cost-optimization case.
3. **Router gets `Bash`.** Verification runs (lint, tsc, integration
   tests) belong on the router — it's the only thing that knows the
   feature is done.
4. **Cross-layer file edits: convention only, no hook.** Folder
   CLAUDE.mds tell each agent its bounds; we trust them and review
   when violations happen.
5. **Project map lives in `feature-router`'s body.** Loaded only when
   the router runs. Root CLAUDE.md keeps just the existing one-paragraph
   stack description plus a `/feature` pointer.
6. **Agents work standalone AND as a team.** Phase 1 ships them as
   plain subagents; Phase 2 adds the team config. If teams API
   shifts, agents still work via `Agent(...)`.
7. **Non-feature work stays on the main agent.** Specialists are
   opt-in via direct `Agent(...)` calls or `/feature` for cross-layer
   work. No new "QA/refactor" agents.

---

## Phased rollout

**Phase 1**: docs + agents, no team yet.

1. Add per-folder CLAUDE.mds (db, backend, frontend) with
   owner-plus-pointer references.
2. Update root `CLAUDE.md` with a one-line `/feature` pointer.
3. Create the three specialist agent definitions in `.claude/agents/`.

At this point, the main agent can manually invoke specialists via
`Agent({subagent_type: "db-engineer", ...})`. We get most of the
context-isolation benefit without depending on the team layer.

**Phase 2**: router + slash command.

4. Add `feature-router` agent (with the project map embedded).
5. Add `/feature` slash command that spawns `feature-router` via the
   `Agent` tool. (No team config — see "Team configuration" above for why.)

Now `/feature ...` is one prompt → full feature.

**Phase 3** (only if Phase 1+2 reveals gaps):

7. Per-task model overrides surfaced in router prompts.
8. Other teams (e.g., `bug-team` with router + debugger; `audit-team`
   for security review). Not needed for MVP.
9. PreToolUse hook enforcing layer ownership (only if convention
   alone proves insufficient).

---

## TL;DR

A `feature-router` (Opus) on top of three specialist subagents —
`db-engineer`, `backend-engineer`, `frontend-engineer` (all Sonnet).
Spawned via `/feature <description>`, which calls `Agent` to invoke
`feature-router`, which in turn calls `Agent` to delegate to the
specialists. (No pre-authored team config — Claude Code teams are
runtime-only, so we orchestrate via nested `Agent` calls instead.)

Folder CLAUDE.mds become per-layer rulebooks that auto-load only for the
agent working in that folder; cross-layer references use
owner-plus-pointer. The detailed project map lives in the router's body
so it costs nothing on routine turns.

Phase 1 (docs + agents) gets most of the win; Phase 2 (router +
`/feature`) closes it; Phase 3 (experimental teams, etc.) only if needed.
