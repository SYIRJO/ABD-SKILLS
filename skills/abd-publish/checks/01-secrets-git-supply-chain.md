# 01 — Secrets, Git History, Supply Chain & Key Rotation

## A. Hardcoded Secrets & Client-Bundle Leaks
Scan source excluding `node_modules/`, `vendor/`, `dist/`, `.next/`, `build/`:
- Patterns: `sk-[A-Za-z0-9]{20,}`, `sk_live_`, `pk_test_`, `sk_test_`, `ghp_`, `github_pat_`, `AKIA[0-9A-Z]{16}`, `xox[baprs]-`, `Bearer [A-Za-z0-9._-]{20,}`, `-----BEGIN (RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----`, DB URLs with embedded passwords (`mysql://user:pass@`, `postgres://...`).
- **Frontend / Mobile Bundle Guard:** Verify NO secret, `service_role`, JWT secret, Stripe `sk_`, or LLM key appears under client env prefixes (`NEXT_PUBLIC_`, `VITE_`, `REACT_APP_`, `EXPO_PUBLIC_`). Verify source maps (`*.js.map`) are disabled or private in prod builds.
- **Test/Sandbox Key Leakage:** Confirm no `sk_test_`, `sandbox`, or demo secrets remain in prod runtime or source defaults.

## B. Git History & `.gitignore` Hygiene
- Run: `git ls-files '*.env*' '*.pem' '*.key' '*credentials*' '*service-account*'` → must return empty.
- Audit history: run `gitleaks detect` / `trufflehog git` or `git log -S "sk_live" -p` / `git log --all --stat -- '*.env*'`. Deleting a secret later does **not** remove it from Git history—**rotate immediately** and rewrite history (`git-filter-repo`) if ever pushed.
- Confirm `.gitignore` covers: `.env`, `.env.*` (keep `!.env.example` with blank secrets), `storage/keys/`, `storage/backups/`, `*.pem`, `*.key`, `credentials.json`, `service-account*.json`, logs, caches.

## C. Secret Rotation Architecture (Control 03)
- Support zero-downtime key rotation via active + prior keyring (`APP_SECRET` + `APP_SECRET_PREVIOUS` or server-side keyring file outside webroot with `0600` perms).
- Retain retired key IDs solely as needed to decrypt historical backups or verify short-lived grace-window signatures; never expose key material in views/logs.
- Document and verify a fast one-click or CLI secret-rotation runbook.

## D. Dependency Vulnerability Audit & Slopsquatting (Control 15)
- Run ecosystem audit commands before release:
  - PHP: `composer audit`
  - Node: `npm audit` / `pnpm audit` / `yarn audit`
  - Python: `pip-audit`
  - Go / Ruby / Rust: `govulncheck ./...` / `bundle audit` / `cargo audit`
- **Slopsquatting / Ghost Packages Defense:** Inspect every AI-added package in `package.json` / `requirements.txt` / `composer.json`. Verify legitimacy, maintainer, download volume, and recent publish history so AI-hallucinated squat packages cannot execute install hooks.
- **No Pirated/Nulled Assets & Backdoor Scan:** Never install cracked/"nulled" themes, plugins, templates, or unverified third-party ZIPs—source only from official registries. Scan vendor/plugin/theme trees for obfuscated backdoor stubs (`eval(base64_decode(...))`, `gzinflate(`, `str_rot13(`, `shell_exec(`, `preg_replace(.*/e)`, hidden admin-creation hooks).
- **Remove Unused Plugins, Themes & Dead Code Completely:** Merely deactivating/disabling unused plugins, themes, packages, feature routes, or legacy templates is insufficient—files left on disk (e.g., `wp-content/plugins/old-slider`) remain reachable and exploitable. Delete unused dependencies, modules, plugins, and dead files cleanly before publish.
- Commit lockfiles (`package-lock.json`, `composer.lock`, `poetry.lock`) to prevent surprise upstream drift.
- **Pre-Publish Brand & Fixture Scrub:** Search codebase, tests, READMEs, and SQL seeds for leftover template/reference app names, demo credentials, debug helper scripts, or mock seed rows and scrub them before deploy.

## E. CI/CD Pipeline & Supply-Chain Integrity
*(For deep release/CI/build pipelines, also load `../SUPPLY-CHAIN-AND-RELEASE.md`.)*
- Audit `.github/workflows/*.yml`: restrict `permissions:` to least privilege (`contents: read`), avoid running `pull_request_target` on untrusted PR code, forbid attacker-controlled branch/PR/issue expressions entering shell scripts, mask custom outputs, never `echo` secrets, scan container builds (`trivy` / `grype`), and never bake `.env` or local secrets into Docker/package build contexts.
- Verify immutable build inputs (pinned SHAs/digests instead of floating tags or branches), package namespace/registry priority (dependency confusion defense), cache isolation between unprivileged PR jobs and release jobs, and update/signature verification covering version, platform, and rollback protection.
