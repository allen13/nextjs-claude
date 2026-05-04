#!/usr/bin/env bash
# UserPromptSubmit hook: pre-flight Next.js error sweep.
#
# When the dev server is up, calls get_errors directly via /_next/mcp and
# injects any results as additionalContext for the next model turn. Silent
# (zero context cost) when there are no errors or no dev server.

set -uo pipefail

PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$(pwd)}"
# shellcheck disable=SC1091
source "$PROJECT_DIR/.claude/hooks/lib.sh"

PORT=$(preview_port) || exit 0
ERR_JSON=$(ndt_call "$PORT" get_errors '{}' 2>/dev/null) || exit 0
[[ -z "$ERR_JSON" ]] && exit 0

EC=$(printf '%s' "$ERR_JSON" | jq -r '(.configErrors // []) | length' 2>/dev/null || echo 0)
ES=$(printf '%s' "$ERR_JSON" | jq -r '(.sessionErrors // []) | length' 2>/dev/null || echo 0)
[[ "$EC" -eq 0 && "$ES" -eq 0 ]] && exit 0

jq -n \
  --arg port "$PORT" \
  --arg errors "$ERR_JSON" \
  --arg ctx "Next.js dev server on :${PORT} reports unresolved errors (configErrors=${EC}, sessionErrors=${ES}). Address them before changing related code.

get_errors output:
$ERR_JSON" \
  '{hookSpecificOutput: {hookEventName: "UserPromptSubmit", additionalContext: $ctx}}'
