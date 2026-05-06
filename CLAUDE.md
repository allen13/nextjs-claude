# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

<!-- END:nextjs-agent-rules -->

For Next.js docs, prefer `mcp__next-devtools__nextjs_docs` (lazy-loaded per query) over reading `node_modules/next/dist/docs/` directly. Both are version-matched; the MCP path keeps context lean.

## Commands

- `bun dev` — start the dev server on http://localhost:3000
- `bun run build` / `bun start` — production
- `bun run lint` / `bun run format` — Biome
- `bun test` — runs against an empty suite by default (integration suite is opt-in via `RUN_INTEGRATION=1`).
- `bun run test:integration` — runs the live-server integration suite (needs `bun dev` up).
- `bun run db:generate` / `db:migrate` / `db:push` / `db:studio` — Drizzle workflow.

## Multi-layer features

For cross-layer feature work, use `/feature <description>` — that spawns the `feature-router` subagent, which decomposes the work, delegates to specialists, runs verification, and synthesizes. See `DESIGN.md` for the architecture and `.claude/agents/` for the definitions.

Specialists available (invoke directly via `Agent({subagent_type: "<name>", ...})` for single-layer work):

- `db-engineer` (Sonnet) — Drizzle schema, RLS, migrations, Data API client.
- `backend-engineer` (Sonnet) — Routes, Server Actions, middleware, session/auth, integration tests.
- `frontend-engineer` (Sonnet) — React 19 client + Tailwind v4 + shadcn + theming.
- `payments-engineer` (Sonnet) — Stripe SDK, webhooks, idempotency, audit logging.
- `security-reviewer` (Opus, read-only) — Auto-invoked by router on payments work; can be invoked directly for ad-hoc audits.

For single-file edits, questions, or trivial changes, the main agent handles directly — no router needed.

## Stack quick reference

Next.js 16 App Router · React 19 · Bun · Biome 2 · Tailwind v4 (`@import "tailwindcss"`, `@theme inline`) · TypeScript strict · `@/*` → `./src/*`. See `package.json`, `biome.json`, `tsconfig.json` for the authoritative versions/config.

## Hooks

This repo wires Claude Code hooks via `.claude/settings.json`. Shared helpers live in `.claude/hooks/lib.sh` (`ndt_call` curls `/_next/mcp` directly so hooks can read dev-server state without a model round-trip).

- **SessionStart** → `session-start.sh` injects routes + project metadata + any current `get_errors` as `additionalContext`. If the dev server isn't running, hints to call `mcp__Claude_Preview__preview_start`.
- **UserPromptSubmit** → `preflight.sh` curls `get_errors`; injects them as `additionalContext` only when non-empty (zero context cost on clean runs).
- **PostToolUse** (`Edit|Write|MultiEdit`) → `lint.sh` runs Biome on the touched file plus `tsc --noEmit` for `.ts`/`.tsx` edits. Blocks with diagnostics on failure.
- **Stop** → `test.sh` runs `bun test`, then HTTP-smoke-checks each running launch.json port, then curls `/_next/mcp` for `get_errors`. Blocks only on real failures; clean runs are silent. `stop_hook_active` prevents loops.
