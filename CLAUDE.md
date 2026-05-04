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
- No test runner is configured (`bun test` runs against an empty suite).

## Stack quick reference

Next.js 16 App Router · React 19 · Bun · Biome 2 · Tailwind v4 (`@import "tailwindcss"`, `@theme inline`) · TypeScript strict · `@/*` → `./src/*`. See `package.json`, `biome.json`, `tsconfig.json` for the authoritative versions/config.

## Hooks

This repo wires Claude Code hooks via `.claude/settings.json`. Shared helpers live in `.claude/hooks/lib.sh` (`ndt_call` curls `/_next/mcp` directly so hooks can read dev-server state without a model round-trip).

- **SessionStart** → `session-start.sh` injects routes + project metadata + any current `get_errors` as `additionalContext`. If the dev server isn't running, hints to call `mcp__Claude_Preview__preview_start`.
- **UserPromptSubmit** → `preflight.sh` curls `get_errors`; injects them as `additionalContext` only when non-empty (zero context cost on clean runs).
- **PostToolUse** (`Edit|Write|MultiEdit`) → `lint.sh` runs Biome on the touched file plus `tsc --noEmit` for `.ts`/`.tsx` edits. Blocks with diagnostics on failure.
- **Stop** → `test.sh` runs `bun test`, then HTTP-smoke-checks each running launch.json port, then curls `/_next/mcp` for `get_errors`. Blocks only on real failures; clean runs are silent. `stop_hook_active` prevents loops.
