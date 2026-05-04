#!/usr/bin/env bash
# PostToolUse hook: lint the file Claude just edited.
#
# - Runs `biome check` on supported source files (fast, single-file).
# - Runs `tsc --noEmit` on the whole project for .ts/.tsx edits
#   (TypeScript is project-wide; tsconfig has incremental:true so reruns are fast).
# - On failure, returns {decision:"block", reason:<output>} so Claude sees and fixes.

set -uo pipefail

INPUT=$(cat)
FILE_PATH=$(printf '%s' "$INPUT" | jq -r '.tool_input.file_path // empty')
PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$(pwd)}"

if [[ -z "$FILE_PATH" ]]; then
  exit 0
fi

# Skip generated / vendored paths.
case "$FILE_PATH" in
  */node_modules/*|*/.next/*|*/.git/*|*/.claude/*) exit 0 ;;
esac

# Only lint source-y files. Biome handles ts/js/jsx/tsx/json/css.
case "$FILE_PATH" in
  *.ts|*.tsx|*.js|*.jsx|*.mjs|*.cjs|*.css|*.json|*.jsonc) ;;
  *) exit 0 ;;
esac

cd "$PROJECT_DIR"

OUTPUT=""
FAILED=0

if BIOME_OUT=$(bun x biome check "$FILE_PATH" 2>&1); then
  :
else
  OUTPUT+="biome check failed:"$'\n'"$BIOME_OUT"$'\n\n'
  FAILED=1
fi

case "$FILE_PATH" in
  *.ts|*.tsx)
    if TSC_OUT=$(bun x tsc --noEmit 2>&1); then
      :
    else
      OUTPUT+="tsc --noEmit failed:"$'\n'"$TSC_OUT"$'\n'
      FAILED=1
    fi
    ;;
esac

if [[ $FAILED -eq 1 ]]; then
  jq -n --arg reason "$OUTPUT" '{decision:"block", reason:$reason}'
fi

exit 0
