# ABD-SKILLS

**Version 1.2.0** (see [`VERSION`](VERSION) and [`CHANGELOG.md`](CHANGELOG.md))

A production-ready collection of Agent Skills designed to work identically across **Claude Code**, **OpenCode**, and **Antigravity IDE** (compliant with the [Agent Skills](https://agentskills.io) specification).

## Included Skills

| Skill | Purpose | Key Capabilities |
|---|---|---|
| [`abd-design`](skills/abd-design/SKILL.md) | Enterprise & ERP System Design | Greenfield 8-phase architecture blueprints, 15-point codebase architecture audit & Strangler/Expand-Contract refactoring, Modular Monolith/DDD boundaries, Double-Entry & Inventory ledgers, `Draft -> Posted -> Reversed` lifecycles, Fiscal locks, Outbox/Sagas/CQRS, and ADRs |
| [`abd-helper`](skills/abd-helper/SKILL.md) | Intelligent Skill Router | Zero-dependency Node.js 18+ and Python 3 routers that scan Claude Code, OpenCode, and Antigravity skill roots and route tasks via IDF + intent scoring |
| [`abd-publish`](skills/abd-publish/SKILL.md) | Pre-Publish Security & Production Gate | Full-stack OWASP/auth/secrets/supply-chain/runtime security audits, Fast-Gate release checks, and JSON/ledger validators |
| [`abd-seo`](skills/abd-seo/SKILL.md) | Technical SEO, CWV & GEO Playbook | Core Web Vitals optimization, programmatic SEO, JSON-LD structured data, and AI Search / LLM visibility readiness |
| [`abd-tenants`](skills/abd-tenants/SKILL.md) | Multi-Tenant SaaS Architecture | Tenancy models (Pooled/RLS vs Schema vs Silo), cross-tenant isolation in DB/Cache/Queues, billing, onboarding, and 12-point launch gate |
| [`abd-test`](skills/abd-test/SKILL.md) | QA Strategy & Test Engineering | Testing pyramid, k6 load/stress/spike/soak testing, contract/mutation/chaos testing, flaky-test triage, and release metrics |

---

## Installation

### Option 1: Install across Claude Code, OpenCode & Antigravity (Recommended)

**Windows (PowerShell):**
```powershell
git clone https://github.com/SYIRJO/ABD-SKILLS.git
cd ABD-SKILLS
.\install.ps1
```

**macOS / Linux (Bash):**
```bash
git clone https://github.com/SYIRJO/ABD-SKILLS.git
cd ABD-SKILLS
bash install.sh
```

Target a single runtime with `-Runtime claude|opencode|antigravity` (PowerShell) or `--runtime claude|opencode|antigravity` (Bash).

#### Target directories synced
- **Claude Code:** `~/.claude/skills/<skill>`
- **OpenCode:** `~/.config/opencode/skills/<skill>`
- **Antigravity:** `~/.gemini/config/skills/<skill>` and `~/.agents/skills/<skill>`

### Option 2: Universal Skills CLI (`npx skills`)

```bash
npx skills add SYIRJO/ABD-SKILLS
```

### Option 3: Claude Code Plugin Marketplace

Inside Claude Code:
```text
/plugin marketplace add SYIRJO/ABD-SKILLS
/plugin install abd-skills@abd-skills-marketplace
```

---

## Verification

Run the zero-dependency verification suite (Node.js 18+):

```bash
node scripts/verify-skills.mjs
```

It validates:
1. Agent Skills YAML frontmatter rules (`^[a-z0-9]+(-[a-z0-9]+)*$`, matching directory names, description lengths `1..1024`).
2. Claude Code `.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json` schemas.
3. Relative Markdown links and absence of hardcoded machine/workspace paths.
4. One version number: `VERSION`, both Claude plugin manifests, and both `abd-helper` implementations must agree.
5. `abd-helper` routing accuracy across the specialist `abd-*` skills, and Node/Python parity (see below).
6. `abd-publish` automated validator tests.

### abd-helper routing tests

`tests/abd-helper/cases.json` holds 131 routing requests (English and Arabic) in four batches (`core`, `heldout`, `fresh`, `unseen`) plus requests that must **not** match any skill. `unseen` was measured before any tuning and is the honest accuracy figure; the others were used while tuning, so treat them as regression guards.

```bash
node tests/abd-helper/routing.test.cjs                 # repo skills only (what CI runs)
node tests/abd-helper/routing.test.cjs --descriptions  # one query per skill, built from its own description
node tests/abd-helper/routing.test.cjs --installed     # every skill installed on this machine (default runtime: claude)
node tests/abd-helper/parity.cjs                       # Node and Python helpers must agree (set PYTHON=... if python3 is not on PATH)
node skills/abd-helper/scripts/abd_helper.node.js --version
```

Latest measurement with 142 skills installed for Claude Code: top-1 91% / top-3 95% over all cases; on the `unseen` batch top-1 68% / top-3 73%. Read the top 3 candidates when confidence is not high.

On POSIX (Linux/macOS), you can also run the full OS symlink/`O_NOFOLLOW` CLI suite for `abd-publish`:
```bash
node --test skills/abd-publish/validate-coverage-ledger.test.cjs skills/abd-publish/validate-findings.test.cjs
```
