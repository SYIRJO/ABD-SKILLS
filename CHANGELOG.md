# Changelog

Version number lives in `VERSION`; `scripts/verify-skills.mjs` keeps the manifests and both `abd-helper` implementations in step with it.

## 1.3.1

### abd-test
- Added full visual evidence capture (`screenshot: 'on'`, `trace: 'retain-on-failure'`, `video: 'retain-on-failure'`, full-page milestone attachments, interactive HTML report, and Markdown executive audit summary).
- Added **Google Drive** archiving workflow storing each run's reports and evidence pack in a dated folder named `<ProjectName> - <YYYY-MM-DD>`, with clickable evidence links wired into both the `Summary` and `Test Cases & Results` tabs of the Google Sheets QA report.

## 1.3.0

### abd-test
- New `e2e-agents` mode and reference `references/playwright-e2e-agents-and-reporting.md` integrating Playwright's three official Test Agents (`playwright-test-planner`, `playwright-test-generator`, `playwright-test-healer`) without n8n, complete with human plan approval gates, strict healer guardrails (backup + diff verification, no weakened assertions or `test.fixme`), and safety boundaries.
- Added standardized 3-tab **Google Sheets QA Report** workflow (`Summary`, `Test Cases & Results`, `Defects & Untested`) synced via `gsheets` CLI / Google Sheets MCP or UTF-8 BOM CSV fallback.

## 1.2.0

### abd-helper
- Runtime-aware routing: only recommends skills loadable in the current agent (auto-detected, or `--runtime` / `--all-runtimes` / `ABD_HELPER_RUNTIME`); reports better matches that exist only for other agents.
- Arabic request terms and everyday phrasing (concept thesaurus) are expanded to routing keywords.
- Exact-skill triggers for skills with generic names; fixed the gate that suppressed `caveman-commit` / `caveman-review`; new boosts for debugging, commit messages and the new `abd-seo` topics.
- Python version follows symlinked skill folders and matches the Node version (0 mismatches on the parity set).
- New `--version` flag.

### abd-seo
- New reference `content-commerce-links-monitoring.md` and modes `content`, `commerce`, `links`, `drift`: E-E-A-T, content briefs, SERP-overlap clustering, SXO, e-commerce and image SEO, backlink / disavow, SEO drift monitoring.

### Tests and tooling
- `.github/workflows/ci.yml` is now manual (`workflow_dispatch`) only; run `node scripts/verify-skills.mjs` locally before pushing.
- `tests/abd-helper`: routing accuracy suite (131 cases + negatives), description-derived self test, Node/Python parity check.
- `scripts/verify-skills.mjs`: version-consistency check and the helper tests.

## 1.1.0
- Added `abd-design` (enterprise and ERP system design).

## 1.0.0
- Initial release: `abd-helper`, `abd-publish`, `abd-seo`, `abd-tenants`, `abd-test` for Claude Code, OpenCode and Antigravity.
