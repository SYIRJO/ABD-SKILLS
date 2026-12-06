# 02 — Authentication, Authorization (IDOR), Sessions & Account Controls

## A. Authentication & Authorization (IDOR / Broken Access Control)
- **Deny by Default:** Enumerate every route, API endpoint, webhook, and Server Action. Verify authentication middleware covers every private route (especially routes added late in development, debug routes `/__debug*`, portals, and AJAX endpoints).
- **Object-Level Access (IDOR / BOLA):** For every `/{id}` or `?id=` read, update, export, PDF, or delete handler, confirm the server verifies ownership or tenant/branch scope against the **server session user**, not a client-supplied `user_id` or `role`.
- **Two-Account & Incognito Cross-Test:** Log into User A and try accessing/mutating User B's record IDs; visit all dashboard/API URLs logged out.
- **No Hand-Rolled Weak Crypto:** Reject `md5`/`sha1`/`sha256` for password hashing—require `bcrypt` or `Argon2id` (`password_hash(..., PASSWORD_DEFAULT)` + constant-time `password_verify()`). Prevent username enumeration via timing-safe dummy checks on login.
- **Role / Paywall Enforcement & Offboarding:** Enforce least-privilege individual accounts (never shared admin logins) and role/subscription checks on every backend handler—never rely on hidden frontend buttons or `localStorage` booleans. Immediately **delete/revoke accounts, API tokens, SSH keys, and active sessions** of departing staff or contractors (`old-dev`) rather than leaving dormant logins behind.
- **Portal Isolation & Helper Fallback IDOR:** In apps with multiple user classes (e.g., Customer / Salesman / Driver portals vs. Admin/Staff ERP), block external/portal roles from shared ERP dashboards, notification feeds, catalog/price autocomplete APIs, and `/export/*` routes; forbid silent helper fallbacks (such as defaulting to record `#1` when a user profile link is missing).
- **Canonical Module & Action-Verb Alignment:** Verify every `requirePermission($module, $action)` (or RBAC gate) uses a canonical module name registered in the role matrix (no phantom module typos) and matches the real mutation (`delete`/cancel/reverse require `delete`, updates/moves require `edit`—never `view`/`create`/`edit` on delete endpoints).

## B. Two-Factor Authentication — TOTP (Control 04)
- Offer RFC 6238 TOTP (6-digit, 30s period, `±1` drift tolerance, constant-time `hash_equals`) + hashed single-use emergency recovery codes (`bcrypt`), enforced at least for admin/finance accounts.
- Gate pending 2FA sessions separately (`_pending_2fa` short TTL) so partial logins cannot access authenticated routes before OTP completion.

## C. Step-Up Authentication (Control 05)
- Require fresh password (and TOTP if enabled) re-verification (e.g., 15-minute window or explicit confirmation field) before sensitive operations: changing password (`current_password` required!), disabling 2FA, modifying user permissions/roles, rotating secrets, toggling Emergency Lockdown, downloading/deleting backups, or issuing API tokens.

## D. Session Security (Control 06)
- Enforce `HttpOnly`, `SameSite=Lax` or `Strict`, `Secure` on HTTPS, `session.use_strict_mode=1`, and `use_only_cookies=1`.
- Regenerate session ID on every privilege/login transition (`session_regenerate_id(true)`).
- Enforce idle + absolute expiration timeouts, server-side revocation (`user_sessions` DB check on *every* authenticated portal/API), and automatic invalidation upon password change or user deactivation.
- **JWT Checks (if used):** Explicitly enforce expected algorithms (`['HS256']` / `['RS256']`)—reject `"none"` and key-confusion vectors; require high-entropy signing secrets and short expiries + refresh rotation.

## E. Brute Force, Credential Stuffing, Password Reset, Open Redirects & GDPR
- **Brute Force, Distributed Credential Stuffing & Pre-Hash Risk Gate (Control 07):** Throttle failed login, OTP, and password-reset attempts per account+IP and per IP window (e.g., 5/15m), **and verify defenses do not break under distributed botnets or Account Lockout DoS**:
  - **Evading Naive Caps & Lockout DoS:** Botnets running leaked `combo_list` attacks across thousands of IPs send only 1–2 tries per IP/account (evading both per-IP limits and 5-attempt locks), while naive hard lockouts let attackers deliberately lock out legitimate users.
  - **Protect Expensive Password Hashing (`bcrypt` / `Argon2id`) With Cheap Pre-Gates:** Password hashing is ~100,000x more CPU-expensive than normal session reads—unfiltered bots reaching `password_verify()` cause `503` CPU exhaustion. Put a **cheap multi-signal risk check** *before* hashing (combine TLS/ClientHello fingerprint `JA3`/`JA4` vs. claimed `User-Agent`, per-client failure velocity, and device/IP/ASN reputation—never one spoofable header alone): pass **low risk** directly, step up **medium risk** to **CAPTCHA/Turnstile** or adaptive progressive delay, and drop **high risk** bot traffic *before* calling `password_verify()`. Also screen against breached-password lists on signup/reset.
- **Password Reset Security:** Single-use cryptographic tokens (`>= 32 bytes`), strict expiry (`< 1h`), hashed at rest in DB, rate-limited reset requests.
- **Open Redirects:** Validate all `redirect` / `next` / `returnTo` / `HTTP_REFERER` targets—allow only single-leading-slash relative paths (`/path`, rejecting `//evil.com`, `\`, CRLF) or strict same-host allowlists.
## F. Federated Identity, Passkeys & HTTP Framing Controls
*(For OAuth/OIDC, SAML, WebAuthn, mTLS, or proxies/CDNs, also load `../WEB-PROTOCOL-AND-AUTH.md`.)*
- **OAuth / OIDC / Account Linking:** Enforce exact `redirect_uri` ownership, session-bound `state` + PKCE, issuer/audience/nonce validation on ID tokens, and verified current-session + step-up checks before linking/unlinking email, phone, IdP, or passkey identities.
- **WebAuthn & MFA Assurance:** Verify challenge, RP ID, expected origin, credential ownership, and user-verification flag; ensure enrollment, disabling, recovery codes, or fallback paths cannot downgrade prior MFA assurance.
- **Proxy, Framing & Cache:** Validate `Host` / `Forwarded` / `X-Forwarded-*` trust boundaries (trusted proxies strip untrusted headers), guard against HTTP request smuggling / cache deception on private endpoints, and prevent mTLS fail-open fallbacks.
