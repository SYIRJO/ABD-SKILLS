# Technical SEO, Core Web Vitals & Edge/Server Hacks

Actionable engineering patterns for crawlers, rendering, speed, and log-level diagnostics.

---

## 1. Core Web Vitals (p75 Field Targets)

Google evaluates Core Web Vitals strictly on **75th-percentile field data** (CrUX / Search Console), not one synthetic Lighthouse run:
- **LCP (Largest Contentful Paint) <= 2.5s**
- **INP (Interaction to Next Paint) <= 200ms** *(replaced FID)*
- **CLS (Cumulative Layout Shift) <= 0.1**

### LCP Engineering Hacks
1. **Priority Hint on LCP Hero Image (`fetchpriority="high"`):** Never lazy-load the hero LCP image; explicitly prioritize it and lock dimensions:
   ```html
   <img src="/assets/img/hero.webp" fetchpriority="high" decoding="async" width="1200" height="630" alt="Hero title">
   ```
2. **Preload Hidden LCP Assets:** If the LCP image is triggered via CSS `background-image` or late component markup, add `<link rel="preload" as="image" href="/assets/img/hero.webp" fetchpriority="high">` in `<head>`.
3. **Collapse TTFB:** Serve SSR HTML cleanly with edge caching/CDN for public routes, eliminate `N+1` DB queries, enforce DB indexes + Cursor pagination, and compress responses (`Brotli`/`gzip`).
4. **Zero Render-Blocking Chains:** Inline minimal critical above-the-fold CSS; add `defer` or `type="module"` to non-critical scripts.

### INP Engineering Hacks (`<= 200ms` Across All Clicks/Taps)
1. **Break Up Long Main-Thread Tasks (`> 50ms`):** Yield between heavy DOM/JS work so the browser paints visual feedback immediately:
   ```js
   async function processChunks(items) {
     for (const item of items) {
       renderItem(item);
       if (navigator.scheduling && navigator.scheduling.isInputPending && navigator.scheduling.isInputPending()) {
         await (globalThis.scheduler?.yield ? scheduler.yield() : new Promise(r => setTimeout(r, 0)));
       }
     }
   }
   ```
2. **Isolate 3rd-Party Bloat:** Defer chat widgets, tag managers, heatmaps, and analytics until post-load/interaction; never let third-party JS block input handlers during initial hydration.
3. **Debounce Continuous Listeners:** Throttle scroll/resize/live-search inputs and avoid layout thrashing (reading `offsetHeight` immediately after mutating styles inside loops).

### CLS Engineering Hacks (`<= 0.1`)
1. **Explicit Media Dimensions & Aspect Ratio:** Always declare `width` and `height` (or CSS `aspect-ratio`) on `<img>`, `<video>`, `<svg>`, ads, and `<iframe>` containers.
2. **Pre-Reserve Dynamic Slot Height:** Wrap cookie banners, async stock widgets, and injected alerts in fixed `min-height` containers (or render CSS skeleton placeholders matching final row geometry).
3. **Font Swap Stability:** Use `font-display: optional` (or `swap` paired with `@font-face` `size-adjust`) so late Arabic/Latin webfont loading does not shift headings vertically.

---

## 2. Speculation Rules API (Near-`0ms` Next-Page Navigation)

Supersedes brittle `rel="prefetch"` tags in Chromium-based browsers—prerendering high-intent next pages in background *only when hovered/likely* without distorting bot crawls:

```html
<script type="speculationrules">
{
  "prerender": [
    {
      "where": {
        "and": [
          { "href_matches": "/*" },
          { "not": { "href_matches": "/logout*" } },
          { "not": { "href_matches": "/cart/*" } },
          { "not": { "href_matches": "/checkout*" } },
          { "not": { "selector_matches": "[data-no-prerender]" } }
        ]
      },
      "eagerness": "moderate"
    }
  ]
}
</script>
```
**Safety rule:** Always exclude state-changing GET routes (`/logout`), personalized/cart endpoints, and authenticated admin pages from automatic prerendering. If running strict CSP (`script-src 'self'`), serve with a per-request CSP nonce or avoid inline scripts if unsupported—verify zero CSP violations in DevTools.

---

## 3. SSR, Hydration Gaps & SPA Soft-404 Prevention

### Raw HTML Test ("Disable JS" Litmus Check)
Crawlers fetch raw HTML first and queue JS rendering separately (if at all—most AI fetchers never run JS):
- Test any page with JavaScript disabled in DevTools (`Ctrl+Shift+P -> Disable JavaScript`) or inspect `curl -s <url>`:
  - `<h1>`, primary body copy, internal `<a href="...">` links, `<title>`, `<meta name="description">`, and `<link rel="canonical">` **must** exist in raw initial HTML.
  - **Streaming SSR Trap (React/Next.js):** Do not wrap core SEO article body or product specs inside slow `Suspense` fallbacks that risk incomplete snapshots before bot cutoffs.

### True HTTP `404` / `410` vs. Soft 404s
- Missing records (`/products/deleted-slug`) must return actual HTTP **`404 Not Found`** or **`410 Gone`** headers from the server/middleware—never HTTP `200 OK` wrapping a `"Not Found"` UI template (a classic SPA bug that wastes crawl budget and poisons index health).

---

## 4. Parameter Chaos & Faceted Navigation Control

Combinatorial filters (`?color=red&size=xl&sort=asc&utm_source=...`) multiply crawlable URLs exponentially and dilute internal PageRank:
1. **Tracking Parameters (`utm_*`, `fbclid`, `ref`, `sessionid`):** Strip server-side or ignore via edge middleware + enforce clean self-referencing `rel="canonical"` pointing to the parameterless canonical URL.
2. **Facet Classification Rule:**
   - **High-demand combinations** (e.g., `/fresh-chicken/breast-fillet`): Promote to clean static URL paths with unique copy + canonical + sitemap entry.
   - **Low-value / multi-filter combinations** (e.g., 3+ combined filters, price sliders, `sort=`): Keep out of crawlable `<a>` links (drive via `<button>`/JS state) OR emit `<meta name="robots" content="noindex, follow">` / `X-Robots-Tag: noindex, follow`. Do **not** block in `robots.txt` if already indexed, otherwise crawlers cannot see the `noindex` directive to drop them.

---

## 5. Sitemap Architecture & Instant Multi-Engine Indexing

- **Cleanliness:** Sitemaps must contain **only** HTTP `200 OK`, indexable, canonical URLs. Exclude `noindex`, `301`/`302`, `404`, and paginated filter URLs.
- **Sharding (`> 50,000` URLs or `50 MB`):** Split into `/sitemap-products.xml`, `/sitemap-categories.xml`, `/sitemap-guides.xml` referenced by `/sitemap.xml` (`<sitemapindex>`), maintaining accurate `<lastmod>` only when meaningful content changes (fake timestamp bumping gets ignored).
- **IndexNow Push (Bing / ChatGPT / Copilot / Yandex):** Send lightweight POST pings on create/update/delete (`https://api.indexnow.org/indexnow`) with your host key file at `/<key>.txt`. Google ignores IndexNow—submit XML sitemaps in Search Console instead.

---

## 6. Server Log File Analysis (Crawl Budget Truth Serum)

Don't guess what bots crawl—filter Nginx/Apache/Cloudflare access logs for verified `Googlebot` / `Bingbot` / `OAI-SearchBot` hits:
- **Red Flags to Hunt:**
  1. `Crawl Waste Ratio > 25%` (bot hits wasted on `?sort=`, `?page=49`, tracking params, old feeds, or dead assets instead of revenue pages).
  2. High `5xx` or `429` rates served to verified search bots (throttles crawl capacity fast).
  3. Multi-hop redirect chains (`301 -> 301 -> 200` — collapse directly to final `200` destination).
  4. High-value money/product pages untouched for 30+ days (add hub internal links closer to root).
