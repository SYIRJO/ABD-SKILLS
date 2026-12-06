#!/usr/bin/env bash
# Install all ABD skills into Claude Code, OpenCode, and Antigravity skill roots.
set -euo pipefail

RUNTIME="all"
SKIP_VERIFY=0

while [ "$#" -gt 0 ]; do
  case "$1" in
    --runtime)
      RUNTIME="${2:-all}"
      shift 2
      ;;
    --skip-verify)
      SKIP_VERIFY=1
      shift
      ;;
    -h|--help)
      cat <<'EOF'
Usage: ./install.sh [--runtime all|claude|opencode|antigravity] [--skip-verify]
EOF
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 2
      ;;
  esac
done

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILLS_SRC="$REPO_ROOT/skills"

if [ ! -d "$SKILLS_SRC" ]; then
  echo "Expected skills directory at: $SKILLS_SRC" >&2
  exit 1
fi

install_to_root() {
  local label="$1"
  local target_root="$2"
  mkdir -p "$target_root"
  for skill_dir in "$SKILLS_SRC"/*/; do
    [ -d "$skill_dir" ] || continue
    local name
    name="$(basename "$skill_dir")"
    local dst="$target_root/$name"
    rm -rf "$dst"
    cp -R "$skill_dir" "$dst"
    echo "[$label] Installed $name -> $dst"
  done
}

case "$RUNTIME" in
  all)
    install_to_root "claude" "$HOME/.claude/skills"
    install_to_root "opencode" "$HOME/.config/opencode/skills"
    install_to_root "antigravity" "$HOME/.gemini/config/skills"
    install_to_root "antigravity" "$HOME/.agents/skills"
    ;;
  claude)
    install_to_root "claude" "$HOME/.claude/skills"
    ;;
  opencode)
    install_to_root "opencode" "$HOME/.config/opencode/skills"
    ;;
  antigravity)
    install_to_root "antigravity" "$HOME/.gemini/config/skills"
    install_to_root "antigravity" "$HOME/.agents/skills"
    ;;
  *)
    echo "Invalid --runtime '$RUNTIME'. Expected all|claude|opencode|antigravity." >&2
    exit 2
    ;;
esac

if [ "$SKIP_VERIFY" -eq 0 ] && command -v node >/dev/null 2>&1 && [ -f "$REPO_ROOT/scripts/verify-skills.mjs" ]; then
  echo ""
  node "$REPO_ROOT/scripts/verify-skills.mjs"
fi

echo ""
echo "Done. Restart Claude Code / OpenCode / Antigravity if new skills do not appear immediately."
