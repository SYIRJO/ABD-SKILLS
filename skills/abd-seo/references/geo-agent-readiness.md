# GEO, AI Answer Citations & Agent Readiness (`AgentReady`)

Strategies to win citations and shortlist recommendations across Google AI Overviews, ChatGPT Search, Perplexity, Claude, and autonomous shopping/research agents.

---

## 1. Google Stance vs. Multi-Engine Reality (2025–2026)

- **Google AI Overviews / AI Mode:** Explicitly runs on Google's core Search ranking, helpful-content, and E-E-A-T systems. **No special AI markup or `/llms.txt` is required**, and Google warns *against* writing separate AI-targeted pages or fragmenting text into awkward "AI chunks" (*scaled content abuse* policy). Measure visibility in Search Console's **Generative AI performance report** (reports impressions only).
- **ChatGPT Search, Perplexity & Claude:** Rely heavily on **extractable passage formatting**, **Bing/Brave/own indexes** (submit sites missing from Bing Webmaster Tools or `search.brave.com`!), clean raw HTML without JS gates, and structured vendor/pricing files.

**Rule of thumb:** Write clear, authoritative human HTML first (satisfies Google), then organize key answers cleanly so external AI engines lift them effortlessly.

---

## 2. Format Volatility & Citations vs. Recommendations

- **Post-Aug 2026 ChatGPT Retrieval Shift:** Exploited third-party listicles (`-50.5%` citation share) and thin "X vs Y" affiliate pages (`-32.1%`) dropped sharply, while **`site:` / owned official pages** (product docs, official pricing, original research) and **first-party data** surged.
- **Citation ≠ Recommendation:** Your own blog can get cited for facts while competitors win the shortlist recommendation. Shortlists depend on **external third-party consensus** across trusted review platforms (G2, Capterra, TrustRadius), Reddit/community discussions, YouTube videos (transcripts + captions + chapters), podcasts, LinkedIn posts (front-load keywords because opening words become URL slug), press/Digital PR, and Wikipedia/Wikidata entities.
- **Query Fan-Out Coverage:** AI search engines expand one prompt ("best commercial poultry workflow") into **5–10 background sub-queries** (pricing, hygiene compliance, batch yield tracking, regional support). Cover the full sub-question cluster on cohesive pillar/spokes so your domain survives fan-out retrieval.

---

## 3. Princeton GEO Benchmarks (Extractability & Authority)

Ranked levers for passage-level visibility in generative answers (remember: **keyword stuffing actively causes a `-8%` visibility drop**):

| Tactic | Observed GEO Lift | How to Implement Cleanly |
|---|---|---|
| **Named Expert Quotes** | **+41%** | Attribute claims to named specialists with title/role |
| **Specific Dated Statistics** | **+31%** | Cite primary metrics, benchmarks, sample sizes & year ("2026") |
| **Fluency + Plain Clarity** | **+28% / +14%** | Crisp topic sentences; 1 clear idea per paragraph |
| **Authoritative Citations** | **+27%** | Link primary docs/standards/studies |
| **Domain Terminology** | **+18%** | Use exact technical vocabulary searchers/models expect |
| **Keyword Stuffing** | **-8%** | Ban unnatural repetition |

### Standalone Passage Patterns
- **Definition block ("What is X?"):** Open directly under the heading with a crisp **40–60 word** self-contained answer before expanding into nuance.
- **Tables over prose** for multi-criteria comparisons, pricing tiers, limits, and specs.
- **Numbered lists** for step-by-step workflows.
- **Visible freshness date:** Display clear `"Last updated: YYYY-MM-DD"` dates + `dateModified` schema; refresh competitive commercial pages at least quarterly (monthly for fast-moving categories).

---

## 4. `robots.txt` Discovery vs. Training Bot Control

Never treat every AI user agent as one block—a blanket disallow can erase you from user-initiated search answers, while WAF/CDN bot walls often silently return `403` even when `robots.txt` allows them:

| Category | User Agents | Default Policy Guidance |
|---|---|---|
| **Search Discovery Crawlers** | `OAI-SearchBot`, `PerplexityBot`, `Claude-SearchBot`, `meta-webindexer`, `Googlebot`, `Bingbot` | **ALLOW** for visibility in AI Search citations & answers |
| **User-Triggered Fetchers** | `ChatGPT-User`, `Claude-User`, `Perplexity-User`, `meta-externalfetcher` | **ALLOW** (triggered directly when a user asks an AI to read a link, `/pricing`, `/cart`) |
| **Model Training Crawlers** | `GPTBot`, `ClaudeBot`, `meta-externalagent`, `CCBot` | Optional **DISALLOW** if you want training opt-out without losing search citations |
| **Google AI Control** | `Google-Extended` | Controls Gemini model training/grounding only; does **not** remove pages from Google Search |

```text
# Default: allow search discovery & user-triggered reads, opt out of pure training if desired
User-agent: GPTBot
Disallow: /

User-agent: ClaudeBot
Disallow: /

User-agent: *
Allow: /
```
*Always verify HTTP responses directly with those exact `User-Agent` strings (`curl -I -A "OAI-SearchBot"`) to confirm Cloudflare/WAF isn't serving a `403` challenge!*

---

## 5. `AgentReady` Standard & Machine-Readable Endpoints

Audit agent accessibility (`npx is-agentic <domain>` or Frase Agent Readiness Checker) across **Find → Read → Act**:

1. **Essential MUSTs (`AgentReady`):**
   - `AR-FIND-01`: Unblocked crawler & agent path (`robots.txt` + WAF allow).
   - `AR-READ-01`: Core content, pricing, and specs present in **initial HTML** (no JS-only rendering, no gated PDFs, no "Contact sales"-only pricing walls).
   - `AR-READ-02`: Real HTTP status codes (`200`, `404`/`410`, `301`).
   - `AR-ACT-10` *(if product performs tasks)*: MCP server / CLI / structured API.
2. **`/llms.txt` Template (Markdown Root Context):**
   ```markdown
   # Brand Name
   > One-sentence summary of what the product/company does, who it serves, and primary region/currency.

   ## Core Pages
   - [Pricing & Plans](https://example.com/pricing.md): Transparent monthly/annual pricing and limits
   - [Documentation](https://example.com/docs): Setup guides and API reference
   - [Product Overview](https://example.com/features): Key workflows and specs
   ```
3. **`/pricing.md` (Plain-Text Agent-Parseable Pricing):** Include exact currency, billing cadence, tier limits, overages, and included features—agents reading opaque JS tables hallucinate prices (`37%` accuracy off-site vs `60%+` on plain pages).
4. **Markdown Content Negotiation (`MAY`):** Support `Accept: text/markdown` returning clean Markdown at the canonical URL with **`Vary: Accept`** header (never skip `Vary`, or CDNs cache Markdown for human browsers!), or advertise `<link rel="alternate" type="text/markdown" href="/page.md">`.
5. **E-Commerce Agent Path:** Confirm `/cart`, `/checkout`, and product pages return `200` to `ChatGPT-User` / `Claude-User`, with `Product` -> `Offer` (`price`, `priceCurrency`, `availability`), `MerchantReturnPolicy`, and `OfferShippingDetails` in initial HTML.
6. **Emerging Standards:** **OKF (`/okf/`)** (Google Open Knowledge Format bundle for structured data/catalogs) and **WebMCP** (declaring 2–4 top high-intent site actions/forms as structured callable tools backed by existing validation).

---

## 6. Measuring Non-Deterministic AI Visibility

Single manual prompt tests are noisy anecdotes. Run a **3–5x multi-run baseline** across revenue-bearing prompts (`"best [category]"`, `"[brand] pricing"`, `"[brand] vs [competitor]"`):
- Log mention rate with sample size (`e.g., cited 3/5 runs, n=5`) across Google AIO, ChatGPT, Perplexity, and Claude.
- Compare **Mention / Citation Rate** vs **Shortlist Recommendation Rate** vs **Downstream Branded Search & Direct Traffic Lift**.
