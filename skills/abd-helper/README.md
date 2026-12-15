# abd-helper

Routes a task to the most relevant installed agent skill across **Claude Code**, **OpenCode**, and **Antigravity IDE**, scanning the shared `SKILL.md` roots and ranking matches with an IDF-weighted lexical and intent scorer.

## Why both `.py` and `.node.js` exist

- `scripts/abd_helper.node.js` — Zero-dependency **Node.js 18+** router (ideal on Windows or Node-first environments where `python` isn't installed).
- `scripts/abd_helper.py` — Zero-dependency **Python 3** router with identical discovery roots and scoring logic.

## Skill locations scanned (priority order)

Project roots (relative to `cwd`):
- `.agents/skills`
- `.opencode/skills`
- `.claude/skills`
- `.gemini/skills`
- `.superpowers/skills`

Global roots:
- `~/.claude/skills` (Claude Code)
- `~/.config/opencode/skills` (OpenCode)
- `~/.gemini/config/skills` (Antigravity IDE)
- `~/.agents/skills` (Universal `.agents` root)

Duplicate skill directories (symlinks/junctions or shared names) are deduplicated cleanly.

## Install / Sync

Both installers copy `abd-helper` into all four global roots (`~/.claude/skills`, `~/.config/opencode/skills`, `~/.gemini/config/skills`, `~/.agents/skills`) and run a discovery check:

Windows (PowerShell):
```powershell
.\scripts\install.ps1
```

macOS / Linux:
```bash
bash scripts/install.sh
```

## Quick Test

```bash
node ~/.claude/skills/abd-helper/scripts/abd_helper.node.js --list
node ~/.claude/skills/abd-helper/scripts/abd_helper.node.js --explain "run a pre-launch security audit"
python3 ~/.claude/skills/abd-helper/scripts/abd_helper.py --explain "multi-tenant saas row level security"
```

## Examples

- `abd-helper "erp system design modular monolith and double-entry ledger"` -> `abd-design`
- `abd-helper "seo core web vitals and schema audit"` -> `abd-seo`
- `abd-helper "load testing strategy with k6"` -> `abd-test`
- `abd-helper "pre-launch security and secrets gate"` -> `abd-publish`
- `abd-helper "design multi-tenant rls isolation"` -> `abd-tenants`
