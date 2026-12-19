#!/usr/bin/env node
'use strict';
/**
 * abd-helper routing accuracy test.
 *
 *   node tests/abd-helper/routing.test.cjs                 # repo skills only (CI default)
 *   node tests/abd-helper/routing.test.cjs --installed     # skills installed on this machine
 *   node tests/abd-helper/routing.test.cjs --installed --descriptions
 *
 * Options: --runtime claude|opencode|antigravity  --batch core|heldout|fresh|unseen
 *          --min-top1 PCT  --min-top3 PCT  --quiet
 *
 * Exit code 1 when a threshold is missed or a "no skill should match" negative produces a recommendation.
 */
const { helper, loadCases, loadSkills, descriptionQueries } = require('./lib.cjs');

const args = process.argv.slice(2);
const has = (n) => args.includes(n);
const val = (n, d) => {
  const i = args.indexOf(n);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};

const mode = has('--installed') ? 'installed' : 'repo';
const runtime = val('--runtime', 'claude');
const onlyBatch = val('--batch', '');
const quiet = has('--quiet');
// CI defaults for the small repo-only set; no default gate for a machine-specific installed set.
const minTop1 = Number(val('--min-top1', mode === 'repo' ? 90 : 0));
const minTop3 = Number(val('--min-top3', mode === 'repo' ? 100 : 0));

const skills = loadSkills(mode, runtime);
const have = new Set(skills.map((s) => s.name));
const log = (...a) => quiet || console.log(...a);

function rankOf(query, expected) {
  const r = helper.route(query, skills, 5, false);
  const names = r.results.map((x) => x.name);
  const ranks = expected.map((e) => names.indexOf(e)).filter((i) => i >= 0).map((i) => i + 1);
  return { rank: ranks.length ? Math.min(...ranks) : 99, names, rec: r.recommendation };
}

const stats = {};
const misses = [];
let skipped = 0;

if (has('--descriptions')) {
  for (const { skill, q } of descriptionQueries(skills)) {
    const { rank, names } = rankOf(q, [skill]);
    const b = (stats.descriptions = stats.descriptions || { n: 0, top1: 0, top3: 0 });
    b.n += 1;
    if (rank === 1) b.top1 += 1;
    if (rank <= 3) b.top3 += 1;
    if (rank !== 1) misses.push(`rank ${rank > 5 ? '>5' : rank} | [${skill}] ${q.slice(0, 90)} | got ${names.slice(0, 3).join(', ') || '-'}`);
  }
} else {
  const { cases } = loadCases();
  for (const c of cases) {
    if (onlyBatch && c.batch !== onlyBatch) continue;
    const expected = c.expect.filter((e) => have.has(e));
    if (!expected.length) {
      skipped += 1;
      continue;
    }
    const { rank, names, rec } = rankOf(c.q, expected);
    const b = (stats[c.batch] = stats[c.batch] || { n: 0, top1: 0, top3: 0 });
    b.n += 1;
    if (rank === 1) b.top1 += 1;
    if (rank <= 3) b.top3 += 1;
    if (rank !== 1) misses.push(`rank ${rank > 5 ? '>5' : rank} | ${c.q} | want ${expected.join('/')} | got ${names.slice(0, 3).join(', ') || '-'} (${rec || 'no-rec'})`);
  }
}

let falsePositives = 0;
const { negatives } = loadCases();
if (!has('--descriptions') && !onlyBatch) {
  for (const q of negatives) {
    const r = helper.route(q, skills, 3, false);
    if (r.recommendation) {
      falsePositives += 1;
      misses.push(`FALSE-POSITIVE | "${q}" -> ${r.recommendation} (${r.confidence})`);
    }
  }
}

const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
let total = { n: 0, top1: 0, top3: 0 };
log(`abd-helper routing test | mode=${mode}${mode === 'installed' ? ` runtime=${runtime}` : ''} | skills=${skills.length} | skipped(not installed)=${skipped}`);
for (const [batch, s] of Object.entries(stats)) {
  log(`  ${batch.padEnd(12)} n=${String(s.n).padStart(3)}  top1=${String(pct(s.top1, s.n)).padStart(3)}%  top3=${String(pct(s.top3, s.n)).padStart(3)}%`);
  total.n += s.n;
  total.top1 += s.top1;
  total.top3 += s.top3;
}
log(`  ${'TOTAL'.padEnd(12)} n=${String(total.n).padStart(3)}  top1=${String(pct(total.top1, total.n)).padStart(3)}%  top3=${String(pct(total.top3, total.n)).padStart(3)}%  | negatives false-positives=${falsePositives}`);
if (misses.length && !quiet) {
  log('\nNot top-1:');
  misses.forEach((m) => log('  ' + m));
}

let failed = false;
if (total.n === 0) {
  console.error('FAIL no test cases could run (no matching skills installed)');
  failed = true;
}
if (pct(total.top1, total.n) < minTop1) {
  console.error(`FAIL top1 ${pct(total.top1, total.n)}% < required ${minTop1}%`);
  failed = true;
}
if (pct(total.top3, total.n) < minTop3) {
  console.error(`FAIL top3 ${pct(total.top3, total.n)}% < required ${minTop3}%`);
  failed = true;
}
if (falsePositives > 0) {
  console.error(`FAIL ${falsePositives} negative request(s) produced a recommendation`);
  failed = true;
}
if (!failed) log('\nPASS');
process.exit(failed ? 1 : 0);
