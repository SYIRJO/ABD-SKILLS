#!/usr/bin/env bash
# Sync abd-helper into Claude Code, OpenCode, and Antigravity skill roots.
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC_REAL="$(cd "$SRC" && pwd -P)"

TARGETS=(
  "$HOME/.claude/skills/abd-helper"
  "$HOME/.config/opencode/skills/abd-helper"
  "$HOME/.gemini/config/skills/abd-helper"
  "$HOME/.agents/skills/abd-helper"
)

for dst in "${TARGETS[@]}"; do
  if [ -e "$dst" ] || [ -L "$dst" ]; then
    DST_REAL="$(cd "$dst" 2>/dev/null && pwd -P || true)"
    if [ -n "$DST_REAL" ] && [ "$DST_REAL" = "$SRC_REAL" ]; then
      echo "Skipped self: $dst"
      continue
    fi
    rm -rf "$dst"
  fi
  mkdir -p "$(dirname "$dst")"
  cp -R "$SRC" "$dst"
  echo "Installed: $dst"
done

NODE_HELPER="$HOME/.claude/skills/abd-helper/scripts/abd_helper.node.js"
PY_HELPER="$HOME/.claude/skills/abd-helper/scripts/abd_helper.py"

echo ""
if command -v node >/dev/null 2>&1; then
  node "$NODE_HELPER" --list | head -n 25 || true
elif command -v python3 >/dev/null 2>&1; then
  python3 "$PY_HELPER" --list | head -n 25 || true
fi

echo ""
echo "Restart Claude Code / OpenCode / Antigravity if the skill does not appear immediately."
