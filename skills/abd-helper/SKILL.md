---
name: abd-helper
description: "Route the current task to the right installed skill before doing the work. Use when the user asks which skill to use, says abd-helper / route this / pick a skill, when several skills could apply, or when starting a task and the best workflow is unclear. Scans the skills installed for Claude Code, OpenCode, and Antigravity, scores them against the task, and loads the winner."
---

# abd-helper

Pick the right installed skill before diving into the work.

Works across **Claude Code**, **OpenCode**, and **Antigravity**. Runs with either **Node.js 18+** or **Python 3** (zero external packages).

## How to run it

Resolve the script once (checking local project `.claude`/`.opencode`/`.agents`/`.gemini` and user global skill directories) and pass the user's request or task summary:

### Windows (PowerShell)

```powershell
$roots = @(".claude", ".opencode", ".agents", ".gemini")
$bases = @((Get-Location).Path, $env:USERPROFILE)
$py = $null; $js = $null
foreach ($b in $bases) {
  foreach ($r in $roots) {
    $candJs = Join-Path $b "$r\skills\abd-helper\scripts\abd_helper.node.js"
    $candPy = Join-Path $b "$r\skills\abd-helper\scripts\abd_helper.py"
    if (-not $js -and (Test-Path $candJs)) { $js = $candJs }
    if (-not $py -and (Test-Path $candPy)) { $py = $candPy }
  }
}
if (-not $js) { $js = Join-Path $env:USERPROFILE ".config\opencode\skills\abd-helper\scripts\abd_helper.node.js" }
if (Get-Command node -ErrorAction SilentlyContinue) { node $js "<task text>" } else { python $py "<task text>" }
```

### macOS / Linux (Bash)

```bash
for dir in .claude .opencode .agents .gemini "$HOME/.claude" "$HOME/.config/opencode" "$HOME/.gemini/config" "$HOME/.agents"; do
  [ -f "$dir/skills/abd-helper/scripts/abd_helper.node.js" ] && { HELPER_JS="$dir/skills/abd-helper/scripts/abd_helper.node.js"; break; }
  [ -f "$dir/skills/abd-helper/scripts/abd_helper.py" ] && { HELPER_PY="$dir/skills/abd-helper/scripts/abd_helper.py"; break; }
done
if command -v node >/dev/null 2>&1 && [ -n "${HELPER_JS:-}" ]; then
  node "$HELPER_JS" "<task text>"
else
  python3 "${HELPER_PY:-$HOME/.claude/skills/abd-helper/scripts/abd_helper.py}" "<task text>"
fi
```

Then follow this sequence strictly:

1. Run the script with `--top 3` (the default) on the user's task.
2. Read the recommendation and its `Why` column. If confidence is `high` or `medium`:
   - In **Claude Code**: invoke the recommended skill via the `Skill` tool (or read its `SKILL.md`).
   - In **OpenCode**: load the recommended skill with the `skill` tool.
   - In **Antigravity**: read the recommended skill's `SKILL.md` or invoke it by name.
3. If confidence is `low` or two candidates are close, compare the top 2–3 skills' descriptions and pick the narrower match, or ask one clarifying question before proceeding.
4. For vague requests, add `--deep` or route to `brainstorming`.

## Useful flags

- `--list` — print every discovered skill grouped by root (helpful to verify Claude Code, OpenCode, and Antigravity parity).
- `--top N` — show more than 3 candidates.
- `--explain` — show exact matched tokens, intent triggers, and which skill root won.
- `--json` — machine-readable output (`recommendation`, `confidence`, `results[]`).
- `--deep` — also score words inside each `SKILL.md` body (helps when a frontmatter description is sparse).
- `--context-file FILE` — append an error log, diff, or spec file to the task text before scoring.
- `--runtime claude|opencode|antigravity|any` — which agent you are running in (default: auto-detected from where the script is installed, or env `ABD_HELPER_RUNTIME`). Only skills loadable in that agent are recommended.
- `--all-runtimes` — score skills of every agent together (useful for parity checks).
- `--root PATH` — scan an extra skill directory in addition to the defaults.
- `--stdin` — pipe long task text on stdin.

Exit codes: `0` when a skill is recommended (or `--list` succeeds), `3` when no candidate clears the threshold, `2` on invalid usage.

## Runtime-aware routing

The helper scans every agent's skill folders but **recommends only skills installed for the agent you are in** (Claude Code → `.claude`, OpenCode → `.opencode`/`~/.config/opencode`, Antigravity → `.gemini`/`.agents`). If a clearly better match exists only for another agent, the report adds a line `Installed only for other agents (not loadable in <runtime>)` and downgrades the local pick to low confidence, so you can tell the user instead of loading a skill that does not exist here. A skill installed in several agents always resolves to the local copy.

## Arabic and everyday phrasing

Task text may be Arabic: common Arabic request terms (SEO, security audit, tenants, tests, plans, UI, bugs...) and everyday phrasing ("slow to load", "per customer", "sounds like AI") are expanded to routing keywords before scoring. Coverage is a fixed vocabulary, not translation, so if a task returns no match, restate it in one short English sentence and re-run. Measured on unseen requests the top-1 pick is right roughly two times in three and the right skill is in the top 3 about three times in four, so always read the top 3 descriptions when confidence is not high.

## Scanned roots (deduplicated)

Both scripts scan project-local and user-global directories and deduplicate by resolved path and lowercase skill name:

- Project: `.agents/skills`, `.opencode/skills`, `.claude/skills`, `.gemini/skills`, `.superpowers/skills`
- Global: `~/.claude/skills`, `~/.config/opencode/skills`, `~/.gemini/config/skills`, `~/.agents/skills`

## Manual fallback (when no script runtime is available)

If neither Node.js nor Python is installed, classify the task manually:

| Signal in request | Skill to load |
|---|---|
| System design blueprint, ERP architecture, modular monolith, double-entry/inventory ledger, outbox/saga/CQRS | `abd-design` |
| Pre-launch audit, OWASP security gate, secrets scan, go-live check | `abd-publish` |
| SEO audit, Core Web Vitals, JSON-LD schema, GEO / AI search readiness, E-E-A-T, content briefs, backlinks/disavow, product-page or image SEO, SEO drift | `abd-seo` |
| Multi-tenant SaaS architecture, RLS isolation, tenant billing/lifecycle | `abd-tenants` |
| Test strategy, QA pyramid, load testing / k6, chaos or mutation testing | `abd-test` |
| Broken feature, failing test, error trace, root-cause unknown | `systematic-debugging` |
| New feature, open design, requirements unclear | `brainstorming` |
| Multi-step implementation plan or task breakdown | `writing-plans` |
| Writing code or tests, red-green-refactor | `tdd` |
| Writing a commit message | `caveman-commit` |
| Before saying work is done or committing | `verification-before-completion` |
| UI layout, styling, visual polish, responsive design | `frontend-design` |
| Browser automation, inspecting live DOM, clicking pages | `browser` / Playwright skill |

## Rules

- **Do not treat a weak score as permission to guess.** Confidence `low` with disparate matches means clarify with the user first.
- **Do not force a skill on trivial 1-line factual questions.**
- **Cross-runtime safe:** Never hardcode an editor-specific directory or OS slash style when resolving skills.
