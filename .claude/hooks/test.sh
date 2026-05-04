#!/usr/bin/env bash
# Stop hook: three-stage check before letting Claude finish.
#   1. `bun test` (treat empty suite as success).
#   2. HTTP smoke-check preview servers from .claude/launch.json.
#   3. Direct curl of /_next/mcp get_errors via lib.sh::ndt_call. Blocks only
#      when errors actually exist — no model round-trips on clean runs.
# stop_hook_active short-circuits subsequent passes.

set -uo pipefail

INPUT=$(cat)
STOP_HOOK_ACTIVE=$(printf '%s' "$INPUT" | jq -r '.stop_hook_active // false')
PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$(pwd)}"

if [[ "$STOP_HOOK_ACTIVE" == "true" ]]; then
  exit 0
fi

cd "$PROJECT_DIR"

# shellcheck disable=SC1091
source "$PROJECT_DIR/.claude/hooks/lib.sh"

# 1. Tests.
TEST_OUT=$(bun test 2>&1)
TEST_EXIT=$?

# Bun's empty-suite message varies by version: "No tests found!" or
# "0 test files matching ...". Treat either as success.
if [[ "$TEST_EXIT" -ne 0 ]] && ! printf '%s' "$TEST_OUT" | grep -Eqi "no tests found|0 test files"; then
  jq -n --arg reason "Tests failed (bun test exited $TEST_EXIT):

$TEST_OUT" '{decision:"block", reason:$reason}'
  exit 0
fi

# 2. Preview smoke check.
# For each configuration in .claude/launch.json whose port has a listener,
# curl the root and require a 2xx/3xx. Skip ports with no listener (server
# wasn't started this session). Remember the first reachable port for the
# next-devtools check below.
LAUNCH="$PROJECT_DIR/.claude/launch.json"
REACHABLE_PORT=""
if [[ -f "$LAUNCH" ]] && command -v jq >/dev/null && command -v curl >/dev/null; then
  while IFS= read -r entry; do
    [[ -z "$entry" ]] && continue
    NAME=$(printf '%s' "$entry" | jq -r '.name // empty')
    PORT=$(printf '%s' "$entry" | jq -r '.port // empty')
    [[ -z "$PORT" ]] && continue

    if command -v lsof >/dev/null; then
      lsof -tiTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1 || continue
    fi

    CODE=$(curl -sS -m 5 -o /dev/null -w '%{http_code}' "http://localhost:$PORT/" 2>/dev/null || echo "000")
    if [[ ! "$CODE" =~ ^[23] ]]; then
      jq -n \
        --arg name "$NAME" \
        --arg port "$PORT" \
        --arg code "$CODE" \
        --arg reason "Preview smoke check failed: \"$name\" on http://localhost:$port/ returned $code.

Investigate before stopping:
- mcp__Claude_Preview__preview_logs (level: \"error\") to read server stderr
- mcp__Claude_Preview__preview_console_logs to read browser console
- mcp__Claude_Preview__preview_screenshot to see the rendered page" \
        '{decision:"block", reason:$reason}'
      exit 0
    fi
    [[ -z "$REACHABLE_PORT" ]] && REACHABLE_PORT="$PORT"
  done < <(jq -c '.configurations[]?' "$LAUNCH")
fi

# 3. next-devtools error check via direct /_next/mcp curl.
# Block only when errors actually exist; clean runs are silent.
if [[ -n "$REACHABLE_PORT" ]] \
   && [[ -f "$PROJECT_DIR/.mcp.json" ]] \
   && jq -e '.mcpServers["next-devtools"] // empty' "$PROJECT_DIR/.mcp.json" >/dev/null 2>&1; then
  ERR_JSON=$(ndt_call "$REACHABLE_PORT" get_errors '{}' 2>/dev/null || true)
  if [[ -n "$ERR_JSON" ]]; then
    EC=$(printf '%s' "$ERR_JSON" | jq -r '(.configErrors // []) | length' 2>/dev/null || echo 0)
    ES=$(printf '%s' "$ERR_JSON" | jq -r '(.sessionErrors // []) | length' 2>/dev/null || echo 0)
    if [[ "$EC" -gt 0 || "$ES" -gt 0 ]]; then
      jq -n --arg port "$REACHABLE_PORT" --arg errors "$ERR_JSON" \
        --arg reason "Next.js dev server reports errors (configErrors=$EC, sessionErrors=$ES). Fix before stopping.

get_errors output:
$ERR_JSON

For more detail, call mcp__next-devtools__nextjs_call (port: \"$REACHABLE_PORT\") with toolName \"get_logs\" or \"get_page_metadata\"." \
        '{decision:"block", reason:$reason}'
      exit 0
    fi
  fi
fi

exit 0
