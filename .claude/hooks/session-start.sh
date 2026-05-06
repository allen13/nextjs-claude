#!/usr/bin/env bash
# SessionStart hook: inject Next.js project shape + error state once.
#
# The model gets routes, project path, and any current errors as
# additionalContext at session start, eliminating the need for follow-up
# get_routes / get_project_metadata round-trips during the session. Falls
# back to a "start the dev server" hint when nothing is listening.

set -uo pipefail

PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$(pwd)}"
# shellcheck disable=SC1091
source "$PROJECT_DIR/.claude/hooks/lib.sh"

emit_ctx() {
  jq -n --arg ctx "$1" \
    '{hookSpecificOutput: {hookEventName: "SessionStart", additionalContext: $ctx}}'
}

PORT=$(preview_port) || {
  emit_ctx "Next.js dev server is not running. To preview/inspect this app, call mcp__Claude_Preview__preview_start (name: \"next-dev\")."
  exit 0
}

ROUTES=$(ndt_call "$PORT" get_routes '{}' 2>/dev/null || true)
META=$(ndt_call "$PORT" get_project_metadata '{}' 2>/dev/null || true)
ERRORS=$(ndt_call "$PORT" get_errors '{}' 2>/dev/null || true)

PROJECT_PATH="unknown"
if [[ -n "$META" ]]; then
  PROJECT_PATH=$(printf '%s' "$META" | jq -r '.projectPath // "unknown"' 2>/dev/null || echo unknown)
fi

CTX="Next.js dev server live on http://localhost:${PORT} (project: ${PROJECT_PATH})."

if [[ -n "$ROUTES" ]]; then
  CTX+="

Routes (cached from get_routes — re-query via mcp__next-devtools__nextjs_call only if files under src/app changed):
$ROUTES"
fi

if [[ -n "$ERRORS" ]]; then
  EC=$(printf '%s' "$ERRORS" | jq -r '(.configErrors // []) | length' 2>/dev/null || echo 0)
  ES=$(printf '%s' "$ERRORS" | jq -r '(.sessionErrors // []) | length' 2>/dev/null || echo 0)
  if [[ "$EC" -gt 0 || "$ES" -gt 0 ]]; then
    CTX+="

Current errors at session start: configErrors=${EC}, sessionErrors=${ES}.
$ERRORS"
  fi
fi

# Stripe key safety check: warn if a live secret key is loaded outside production.
# Reads .env.local directly (without exporting) — `grep -E '^STRIPE_SECRET_KEY='`.
ENV_FILE="$PROJECT_DIR/.env.local"
if [[ -f "$ENV_FILE" ]]; then
  STRIPE_KEY_LINE=$(grep -E '^STRIPE_SECRET_KEY=' "$ENV_FILE" 2>/dev/null | head -1 || true)
  if [[ -n "$STRIPE_KEY_LINE" ]] && printf '%s' "$STRIPE_KEY_LINE" | grep -q 'sk_live_'; then
    CTX+="

⚠️  WARNING: STRIPE_SECRET_KEY in .env.local appears to be a LIVE key (sk_live_*). This file is loaded by \`bun dev\` — any test interaction will hit production Stripe and move real money. Replace with a sk_test_* key from the Stripe dashboard's Test Mode toggle before continuing."
  fi
fi

emit_ctx "$CTX"
