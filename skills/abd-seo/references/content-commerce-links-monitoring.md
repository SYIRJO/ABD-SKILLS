# Content Quality, SXO, E-commerce, Images, Backlinks & Drift Monitoring

Gap-fill reference for `abd-seo`: topics covered by standalone SEO suites (content briefs, clustering, SXO, product pages, image SEO, link audits, change monitoring) condensed into engineering-ready checklists. Rules below are heuristics unless tagged "official"; verify against current Google Search Central docs before asserting them as fact.

---

## 1. E-E-A-T & Content Quality (Audit Lens)

E-E-A-T is a concept from the Quality Rater Guidelines, **not a direct ranking score**. Trust is the anchor; Experience, Expertise and Authoritativeness support it. Core-update evaluation is continuous, so improvements can lift rankings without waiting for a named update.

| Pillar | What to look for on the page |
|---|---|
| **Experience** | Original photos/screenshots/data, specific first-hand detail, before/after results, process notes that cannot be fabricated |
| **Expertise** | Visible byline + relevant credentials, claims backed by sources, technically correct vocabulary, dated and current |
| **Authoritativeness** | Cited by others in the niche, consistent topical publishing history, reputable mentions, author `sameAs` profiles |
| **Trust** | Clear business identity (About/Contact/legal), HTTPS, transparent sourcing and corrections, real reviews, no deceptive layout |

- **YMYL** topics (health, finance, legal, news, civic/elections, safety) need the highest bar: named expert authors, citations to primary sources, review dates.
- Do not quote per-industry traffic-drop percentages or "watershed update" narratives as Google fact; they are third-party interpretation.

### Minimum-substance heuristics (not Google rules)

| Page type | Floor (words) | Unique content |
|---|---|---|
| Homepage / About | 400-500 | 100% |
| Service / feature / landing | 600-800 | 100% |
| Category page | 400 | 100% (real intro, not only a product grid) |
| Product page | 200-400 | 80%+ (not manufacturer copy) |
| Blog / guide | depth over count; cover the intent fully | 100% |
| Location page (primary / secondary) | 600 / 500 | 60%+ / 40%+ |

Word count is a smell test only. A short page that fully answers the query beats a padded one.

### Location & programmatic page guardrails

- Warn at **30+** near-identical location pages; require written justification at **50+**.
- Doorway signals: only the city name changes, no local facts, no local business presence, keyword-stuffed URLs.
- Safe at scale: integration/docs pages, tool/template pages, glossary entries (200+ unique words), real product pages. Risky: "best X for Y" shells, "[competitor] alternative" without real comparison data, mass AI text with no unique value.

### Title tag hygiene

30-60 characters (display heuristic: Google truncates by pixel width), primary term first, brand last, unique per URL. Reject stuffed or placeholder titles ("Home").

---

## 2. Content Briefs & SERP-Overlap Clustering

### Brief workflow (new page or improve-existing)

1. **Mode:** existing URL -> keep what already works, add only missing/thin/outdated sections (no full rewrite when targeted fixes win). No URL -> build from scratch.
2. **Context:** read the site's own homepage + sitemap first. Every heading, keyword and FAQ must be something the business can credibly deliver. Never copy competitor sections the site cannot back up.
3. **Competitors:** top 5 organic results, excluding non-competitors (encyclopedias, forums, marketplaces, video platforms, directories, aggregators, tool pages). Score each on Depth, Formatting, SEO, UX (1-10).
4. **Gaps:** topic gaps (missing subtopics), depth gaps (shallow coverage), quality gaps (outdated, no expert view, poor structure). Prioritise by `Impact x Competitive Advantage / Effort`.
5. **Intent:** informational / commercial / transactional / navigational, plus the SERP format Google rewards (guide, listicle, comparison table, landing page, tool, video, local pack).
6. **Hub pages:** outline must reference every real child page/category and nothing invented; each gets an internal-link suggestion.

### SERP-overlap clustering (group by how Google ranks, not by word similarity)

| Shared top-10 URLs between two queries | Decision |
|---|---|
| 7-10 | Same page (merge) |
| 4-6 | Same cluster, separate spokes |
| 2-3 | Adjacent clusters, interlink |
| 0-1 | Separate topics |

Expand a seed into 30-50 variants (related searches, People Also Ask, modifiers like `best`/`vs`/`pricing`/`how to`), pre-group by intent to avoid pairwise explosion, then build hub-and-spoke with an explicit internal-link matrix (spokes link up to the hub and sideways to related spokes).

---

## 3. SXO: Page Type Must Match the SERP

A technically perfect page still fails if it is the **wrong page type** for the query.

1. Classify the top 10 results by page type (product, category, comparison, guide, tool/calculator, local result, video) and format/depth.
2. Compute consensus: >60% one type = strong, 40-60% = mixed, <40% = fragmented.
3. Compare to your page and rank the mismatch:

| Your page | SERP expects | Severity |
|---|---|---|
| Blog post | Product pages | CRITICAL (build a product/category page) |
| Blog post | Comparison | HIGH (restructure as comparison matrix) |
| Product page | Informational | HIGH (add an educational layer) |
| Landing page | Tool/calculator | HIGH (build the interactive tool) |
| Service page | Local results | MEDIUM (add local signals + `LocalBusiness`) |

4. Score the page against 2-4 real user stories/personas (what each needs in the first screen, what blocks them, what the next action is) and fix the first-screen gaps before polishing copy.

---

## 4. E-commerce SEO

### Product page checklist

- **Title:** `[Product] - [Key feature] | [Brand]`, under ~60 chars. **Meta description:** product + benefit + price/"from" + CTA, under ~155 chars.
- **Headings:** one H1 = product name; H2s for features, specs, reviews, related. No duplicate H1 across variants.
- **Images:** descriptive filenames and alt (product + distinguishing feature), 3+ images (hero, detail, lifestyle), modern formats, lazy-load only below the fold. Google's merchant-listing guidance asks for at least 50K pixels; 800px+ is common practice, not a rule.
- **Content:** unique description (not supplier copy), specs in a table, on-page reviews (UGC), breadcrumb `Home > Category > Product`, related/cross-sell links, link back to the category.
- **Schema:** `Product` + `Offer` (price, currency, availability, URL) + `AggregateRating`/`Review` only when the reviews are real and visible on the page; keep it in sync with the visible price/stock. Validate in the Rich Results Test and Merchant Center diagnostics.
- **Variants & facets:** one canonical per product, variants via parameters or selectors without index bloat (see faceted-navigation rules in `technical-cwv-hacks.md`).
- **Out of stock / discontinued:** keep the URL with clear status while a return is likely; 301 to the closest replacement or category when permanent; never soft-404.
- **Category pages:** unique intro, filter handling, pagination with self-canonicals, internal links to top products.

---

## 5. Image SEO

| Check | Rule |
|---|---|
| Alt text | Present and descriptive (about 10-125 chars), natural keywords, empty `alt=""`/`role="presentation"` for purely decorative images |
| Filenames | Descriptive, hyphenated, not `IMG_001.jpg` |
| Size budget | Thumbnails < 50 KB, content images < 100 KB, hero < 200 KB (flag above roughly 2x these) |
| Format | WebP/AVIF first, JPEG/PNG fallback via `<picture>`, SVG for icons/logos |
| Loading | Hero: `fetchpriority="high"`, never `loading="lazy"`; below the fold: `loading="lazy"` + `decoding="async"` |
| Layout | Explicit `width`/`height` (or `aspect-ratio`) to prevent CLS; responsive `srcset`/`sizes` |
| Discovery | Images in the sitemap or in crawlable HTML (`<img src>`), not CSS-only backgrounds, for content that should rank in image search |

**Judge the served format, not the URL extension:** many stacks (CDNs, WebP plugins) return WebP/AVIF from a `.jpg` URL via content negotiation. Fetch with a browser `Accept` header and read the real `Content-Type`/magic bytes before recommending a conversion; if the check fails, report the format as unverified.

---

## 6. Backlink Quality & Disavow

### Signals of toxic links

- **Auto-flag:** link networks/PBNs, hacked-site injections (pharma/casino), doorway or spun-content pages, 5+ unrelated domains with the same exact-match anchor, site-wide footer/sidebar links from unrelated sites, domains with a manual penalty.
- **Manual review:** pages with 50+ outbound links, expired/auctioned domains repurposed for links, reciprocal patterns across 10+ domains, thin Web 2.0/article-directory/guest-post-network links, unrelated niches, parked domains with no traffic.
- **Monitor only:** profile/forum/comment links, press-release syndication, generic directories, coupon aggregators.

### Healthy anchor mix (rough benchmarks)

| Site type | Branded | URL | Generic | Exact match | Partial |
|---|---|---|---|---|---|
| SaaS | 40-55% | 15-20% | 10-15% | 3-8% | 10-15% |
| E-commerce | 35-45% | 15-25% | 10-15% | 5-10% | 10-20% |
| Local service | 45-60% | 10-15% | 15-20% | 5-10% | 5-10% |
| Publisher | 30-40% | 20-30% | 10-15% | 3-8% | 10-20% |

### Velocity red flags

10x normal new links in a week (possible negative SEO), 50%+ links lost in a month (check Search Console for manual actions), all new links from one TLD/country (coordinated building), zero new links for 3+ months (content not earning links).

### Disavow (last resort)

Only for: an active manual action, clear negative-SEO evidence, or an obvious link-farm/PBN set that is a meaningful share of the profile. Do **not** disavow low-authority-but-legitimate links, nofollow links, or a handful (<2%) of spam links; Google already ignores most. File format: `# comment` lines and `domain:example.com`, UTF-8 `.txt`.

Free sources to audit and earn links: Search Console Links report, Bing Webmaster Tools, Common Crawl, plus genuine digital PR, original data and partner/supplier mentions.

---

## 7. SEO Drift Monitoring (Pre/Post Deploy)

Treat on-page SEO like code: snapshot a "known good" state, diff after every release.

**Capture per URL:** HTTP status, `<title>`, meta description, canonical, meta robots + `X-Robots-Tag`, H1/H2/H3 lists, JSON-LD (parsed), Open Graph, key CWV numbers, and SHA-256 hashes of the rendered HTML and the schema block. Normalise URLs first (lowercase host, drop default ports, strip `utm_*`, sort params, trim trailing slash).

| Severity | Examples | Response |
|---|---|---|
| **CRITICAL** | New `noindex`, canonical changed/removed, status changed from 200, H1 removed, schema deleted, robots.txt now blocks the page | Block the release / fix immediately |
| **WARNING** | Title or description rewritten, heading structure changed, LCP/INP/CLS regressed past threshold, schema type changed | Investigate within a week |
| **INFO** | Minor copy edits, added OG tags | Review at leisure |

Run the compare step in CI or as a post-deploy smoke test against staging and production; store baselines in the repo or a local database, never in a shared home directory used by tests.
