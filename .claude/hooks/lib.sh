# shellcheck shell=bash
# Shared helpers for Claude Code hooks. Source-only — never run directly.
#
# ndt_call <port> <tool> [args_json]
#   Invoke a next-devtools MCP tool directly against the Next.js dev server's
#   /_next/mcp endpoint over JSON-RPC/HTTP+SSE. Bypasses Claude-side MCP so a
#   shell hook can validate state without a model round-trip.
#   Echoes the unwrapped tool result text (the JSON string that the tool
#   returns inside content[0].text). Returns 1 on transport failure, 2 on
#   JSON-RPC error.
#
# preview_port
#   Echo the first port from .claude/launch.json that has a TCP listener.
#   Returns 1 if launch.json is missing, jq/lsof unavailable, or no port is
#   live. Used to skip work when the dev server isn't running.

ndt_call() {
  local port="$1" tool="$2" args="${3:-{\}}"
  local payload raw data
  command -v curl >/dev/null && command -v jq >/dev/null || return 1

  payload=$(jq -nc --arg tool "$tool" --argjson args "$args" \
    '{jsonrpc:"2.0", id:1, method:"tools/call", params:{name:$tool, arguments:$args}}')

  raw=$(curl -sS -m 5 -X POST "http://localhost:${port}/_next/mcp" \
    -H "Content-Type: application/json" \
    -H "Accept: application/json, text/event-stream" \
    -d "$payload" 2>/dev/null) || return 1

  data=$(printf '%s\n' "$raw" | sed -n 's/^data: //p' | head -1)
  [[ -z "$data" ]] && return 1

  if printf '%s' "$data" | jq -e '.error' >/dev/null 2>&1; then
    return 2
  fi

  printf '%s' "$data" | jq -r '.result.content[0].text // empty'
}

preview_port() {
  local launch="${CLAUDE_PROJECT_DIR:-.}/.claude/launch.json"
  [[ -f "$launch" ]] || return 1
  command -v jq >/dev/null && command -v lsof >/dev/null || return 1
  while read -r p; do
    [[ -z "$p" || "$p" == "null" ]] && continue
    lsof -tiTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1 || continue
    echo "$p"
    return 0
  done < <(jq -r '.configurations[]?.port' "$launch")
  return 1
}
