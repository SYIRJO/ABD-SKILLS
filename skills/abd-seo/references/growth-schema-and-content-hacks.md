# Growth Hacks, Content Pruning, pSEO, Schema (2026) & Local/i18n

Repeatable growth plays, content consolidation, structured data eligibility, and international/local alignment.

---

## 1. Structured Data (Schema.org) — 2025–2026 Reality Check

Never promise retired visual rich results in audit recommendations:

| Schema Type | Visual SERP Rich Result (2026) | Keep for Machine / AI Extraction? |
|---|---|---|
| **`Organization` / `LocalBusiness`** | Knowledge Panel + Local Trust | **YES (Mandatory)** — anchors brand entity & NAP |
| **`Product` + `Offer` / `AggregateRating` / `Review`** | Merchant Listings, price/stock/stars | **YES (Mandatory for commerce)** — feeds Google Shopping & AI buyers |
| **`Article` / `BlogPosting` + `Person` (Author)** | Publisher context & freshness | **YES** — ties `datePublished`, `dateModified`, `author.sameAs` |
| **`BreadcrumbList`** | Clean SERP URL path display | **YES** — clarifies site hierarchy |
| **`FAQPage`** | **Retired on Google SERPs (May 7, 2026)** | **Optional YES** — valid schema.org; helps non-Google AI extract Q&As |
| **`HowTo` / `Course` / `Quiz` / `SitelinksSearchBox` / `EstimatedSalary` / `VehicleListing`** | **Retired / Removed** | **Do not invest solely for Google SERP enhancements** |

### Audit Rule: Inspect Live Rendered DOM
Never declare "no schema found" via `curl` or `web_fetch` alone. Inspect rendered DOM in a browser:
```js
Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
  .map(el => JSON.parse(el.textContent));
```

---

## 2. Quick-Win Ranking Push (Positions 8–20)

Existing pages ranking at positions **8–20** deliver the fastest organic ROI before creating any new URLs:
1. Pull last 90 days from **Google Search Console**: filter `position >= 8 AND position <= 20` sorted by **Impressions descending**.
2. **Internal Link Injection:** Find the top 3–5 highest-authority pages on your site (`site:yourdomain.com "topic"` or internal link report) and add descriptive contextual `<a href="...">` links pointing to the Pos 8–20 target page.
3. **CTR Title & Hook Upgrade:** For pages already in Positions 1–5 with below-benchmark CTR, inspect the live #1 SERP competitor—sharpen `<title>` with concrete specificity (`2026 Pricing`, `[Live Calculator]`, exact niche outcome) while matching search intent.
4. **Query Gap Patch:** Add missing sub-headings addressing secondary GSC queries generating impressions but zero clicks on that page.

---

## 3. Content Pruning (The 4 R's) & Information Gain

Bloated thin/outdated URLs dilute crawl budget and pull down site-wide quality assessments. Audit pages older than 6–12 months with near-zero organic clicks/links/conversions:

| Diagnosis | Action (One of the 4 R's) | HTTP / SEO Execution |
|---|---|---|
| Good topic + outdated/thin | **Rewrite & Upgrade** | Inject **Information Gain**: original field numbers, case studies, proprietary tables, custom diagrams |
| Two URLs targeting same intent | **Consolidate** | Merge best sections into strongest URL; **`301` redirect** weaker URL -> canonical winner; update internal links |
| Niche/old page with minor backlinks | **Redirect (`301`)** | `301` redirect directly to closest broader category/pillar page |
| Zero traffic, zero links, zero value | **Delete (`410`)** | Return true **`410 Gone`** (faster index drop than `404`) and remove from `sitemap.xml` & internal menus |

---

## 4. White-Hat Programmatic SEO (`pSEO`)

Scaling templated landing pages (`"[Service] in [City]"`, `"[Tool] integration with [Tool]"`) fails instantly if pages look like thin doorway swaps:
- **Uniqueness Threshold:** Require **>= 30–40%** distinct data/utility per page (localized pricing/metrics, availability matrices, verified specs, unique comparisons—not find-and-replace city synonyms).
- **Pre-Publish Quality Gate:** In build scripts / SSR controllers, refuse to publish or emit `noindex` automatically if a database row lacks minimum populated attributes (`description_len`, `specs_count >= 3`, `unique_data_blocks >= 2`).
- **Automated Hub-and-Spoke Mesh:** Every programmatic spoke links back to its parent category hub + 4–6 relevant sibling/adjacent spokes so zero URLs sit orphaned (> 3 clicks from root).

---

## 5. Internal Linking Rules (Authority & Context Flow)

- Keep every money page within **<= 3 clicks** from the homepage or primary category hub.
- Audit for **orphan pages** (URLs in `sitemap.xml` with `0` incoming internal links).
- Vary natural descriptive anchor text; never repeat identical spammy exact-match anchors site-wide, and never bury key navigation behind JS `onClick` handlers without `<a href>`.

---

## 6. Multilingual / RTL (`hreflang`) & Local SEO (`GBP` + `NAP`)

### International & Bilingual (`ar` / `en`) Sites
- Keep distinct clean URLs per language (`/ar/...`, `/en/...`) rather than cookie/JS language toggling on one URL (search bots don't switch session cookies reliably).
- Enforce **symmetric return links**: every page listing `hreflang="ar"` and `hreflang="en"` must appear in both directions, include self-referencing `hreflang`, and specify **`hreflang="x-default"`** for unmatched regions/language pickers.
- Match `<html lang="ar" dir="rtl">` accurately per locale and use **absolute** canonicals pointing to the *same-language* page (never cross-canonicalize `/ar/page` to `/en/page`!).

### Local SEO & Physical Branches
- Verify **exact NAP parity** (**N**ame, **A**ddress, **P**hone) character-for-character across:
  1. Website footer / branch landing pages
  2. Embedded `LocalBusiness` JSON-LD (`streetAddress`, `telephone`, `openingHoursSpecification`, `geo`, `sameAs`)
  3. **Google Business Profile (GBP)** & Apple/Bing Maps listings
- On multi-branch businesses, give each physical branch a dedicated indexable `/branches/<city>` landing page with branch-specific NAP, hours, embedded map/directions, and verified local customer reviews.
