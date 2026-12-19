#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const SKILLS_ROOT = path.join(REPO_ROOT, 'skills');

const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const LEAK_PATTERNS = [
  /C:[\\/]Users[\\/]/i,
  /raei-tazaj/i,
  /lareesff/i,
  /\/Users\/[A-Za-z0-9_.-]+\//,
];

let failures = 0;

function ok(msg) {
  console.log(`PASS  ${msg}`);
}

function fail(msg) {
  failures += 1;
  console.error(`FAIL  ${msg}`);
}

function parseFrontmatter(content) {
  const normalized = content.replace(/^\ufeff/, '');
  if (!normalized.startsWith('---')) return null;
  const lines = normalized.split(/\r?\n/);
  let end = -1;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === '---') {
      end = i;
      break;
    }
  }
  if (end === -1) return null;

  const meta = {};
  let key = null;
  for (let i = 1; i < end; i += 1) {
    const line = lines[i];
    if (!line.trim()) continue;
    const m = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (m && !/^[ \t]/.test(line)) {
      key = m[1].toLowerCase();
      let val = m[2].trim();
      if (val === '>' || val === '|' || val === '>-' || val === '|-') val = '';
      meta[key] = val;
    } else if (key && /^[ \t]/.test(line)) {
      meta[key] = `${meta[key] || ''} ${line.trim()}`.trim();
    }
  }
  const cleanVal = (v) => String(v || '').trim().replace(/^["']|["']$/g, '');
  return {
    name: cleanVal(meta.name),
    description: cleanVal(meta.description).replace(/\s+/g, ' '),
    body: lines.slice(end + 1).join('\n'),
  };
}

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '__pycache__') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

function checkSkills() {
  const dirs = fs.readdirSync(SKILLS_ROOT, { withFileTypes: true }).filter((d) => d.isDirectory());
  if (dirs.length !== 6) {
    fail(`Expected 6 skills in ${SKILLS_ROOT}, found ${dirs.length}`);
  }

  for (const dir of dirs) {
    const skillDir = path.join(SKILLS_ROOT, dir.name);
    const skillMd = path.join(skillDir, 'SKILL.md');
    if (!fs.existsSync(skillMd)) {
      fail(`${dir.name}: missing SKILL.md`);
      continue;
    }

    const raw = fs.readFileSync(skillMd, 'utf8');
    const fm = parseFrontmatter(raw);
    if (!fm) {
      fail(`${dir.name}: invalid or missing YAML frontmatter`);
      continue;
    }

    if (fm.name !== dir.name) {
      fail(`${dir.name}: frontmatter name '${fm.name}' does not match directory name '${dir.name}'`);
    } else if (!NAME_RE.test(fm.name) || fm.name.length > 64) {
      fail(`${dir.name}: frontmatter name '${fm.name}' violates Agent Skills regex ${NAME_RE}`);
    } else {
      ok(`${dir.name}: valid frontmatter name '${fm.name}'`);
    }

    if (!fm.description || fm.description.length > 1024) {
      fail(`${dir.name}: description length ${fm.description.length} invalid (must be 1..1024)`);
    } else {
      ok(`${dir.name}: description length ${fm.description.length}/1024`);
    }

    const lineCount = raw.split(/\r?\n/).length;
    if (lineCount > 500) {
      fail(`${dir.name}: SKILL.md has ${lineCount} lines (exceeds 500-line guideline)`);
    } else {
      ok(`${dir.name}: SKILL.md concise (${lineCount} lines)`);
    }

    for (const file of walkFiles(skillDir)) {
      if (!/\.(md|js|cjs|mjs|py|ps1|sh|json)$/i.test(file)) continue;
      const text = fs.readFileSync(file, 'utf8');
      const rel = path.relative(REPO_ROOT, file).replace(/\\/g, '/');

      for (const pat of LEAK_PATTERNS) {
        if (pat.test(text)) {
          fail(`${rel}: matched disallowed local/workspace pattern ${pat}`);
        }
      }

      if (file.endsWith('.md')) {
        const stripped = text.replace(/```[\s\S]*?```/g, '');
        const linkRe = /\[[^\]]+\]\(([^)#\s]+)(?:#[^)]*)?\)/g;
        let m;
        while ((m = linkRe.exec(stripped)) !== null) {
          const target = m[1];
          if (/^(https?:|mailto:|file:)/i.test(target)) continue;
          const resolved = path.resolve(path.dirname(file), target);
          if (!fs.existsSync(resolved)) {
            fail(`${rel}: broken relative Markdown link -> ${target}`);
          }
        }
      }
    }
  }
}

function checkManifests() {
  for (const rel of ['.claude-plugin/plugin.json', '.claude-plugin/marketplace.json']) {
    const full = path.join(REPO_ROOT, rel);
    try {
      JSON.parse(fs.readFileSync(full, 'utf8'));
      ok(`${rel}: valid JSON`);
    } catch (err) {
      fail(`${rel}: invalid JSON (${err.message})`);
    }
  }
}

function checkRouter() {
  const helperJs = path.join(SKILLS_ROOT, 'abd-helper', 'scripts', 'abd_helper.node.js');
  const syn = spawnSync(process.execPath, ['-c', helperJs], { encoding: 'utf8' });
  if (syn.status !== 0) {
    fail(`abd_helper.node.js syntax check failed: ${syn.stderr}`);
    return;
  }
  ok('abd_helper.node.js syntax check');

  const queries = [
    ['erp system design blueprint with modular monolith, double-entry general ledger, and transactional outbox', 'abd-design'],
    ['run a pre-launch security and owasp audit', 'abd-publish'],
    ['audit technical seo, core web vitals, and json-ld schema', 'abd-seo'],
    ['design multi-tenant saas row level security isolation', 'abd-tenants'],
    ['build a k6 load testing and qa pyramid test strategy', 'abd-test'],
  ];

  for (const [query, expected] of queries) {
    const out = execFileSync(
      process.execPath,
      [helperJs, '--root', SKILLS_ROOT, '--only-root', '--json', query],
      { encoding: 'utf8' }
    );
    const parsed = JSON.parse(out);
    if (parsed.recommendation !== expected) {
      fail(`router query '${query}' -> expected '${expected}', got '${parsed.recommendation}'`);
    } else {
      ok(`router query '${query}' -> ${parsed.recommendation} (${parsed.confidence_label})`);
    }
  }
}

function checkPublishValidators() {
  const pubDir = path.join(SKILLS_ROOT, 'abd-publish');
  const ledgerTest = path.join(pubDir, 'validate-coverage-ledger.test.cjs');
  const res = spawnSync(process.execPath, ['--test', ledgerTest], { encoding: 'utf8' });
  if (res.status !== 0) {
    fail(`abd-publish ledger test failed:\n${res.stdout}\n${res.stderr}`);
  } else {
    ok('abd-publish validate-coverage-ledger.test.cjs passed');
  }
}

function checkVersion() {
  const read = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
  const version = read('VERSION').trim();
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    fail(`VERSION '${version}' is not MAJOR.MINOR.PATCH`);
    return;
  }
  const plugin = JSON.parse(read('.claude-plugin/plugin.json'));
  const market = JSON.parse(read('.claude-plugin/marketplace.json'));
  const found = {
    'plugin.json': plugin.version,
    'marketplace.json metadata': market.metadata && market.metadata.version,
    'marketplace.json plugin': market.plugins && market.plugins[0] && market.plugins[0].version,
    'abd_helper.node.js': (read('skills/abd-helper/scripts/abd_helper.node.js').match(/const VERSION = '([^']+)'/) || [])[1],
    'abd_helper.py': (read('skills/abd-helper/scripts/abd_helper.py').match(/^VERSION = "([^"]+)"/m) || [])[1],
  };
  let same = true;
  for (const [where, ver] of Object.entries(found)) {
    if (ver !== version) {
      same = false;
      fail(`version mismatch: ${where} = '${ver}', VERSION = '${version}'`);
    }
  }
  if (same) ok(`version ${version} consistent across VERSION, manifests and abd-helper`);
}

function checkHelperTests() {
  const dir = path.join(REPO_ROOT, 'tests', 'abd-helper');
  const runs = [
    ['routing accuracy (repo skills)', 'routing.test.cjs', ['--quiet']],
    ['routing accuracy (description-derived)', 'routing.test.cjs', ['--descriptions', '--quiet']],
    ['node/python parity', 'parity.cjs', []],
  ];
  for (const [label, file, extra] of runs) {
    const res = spawnSync(process.execPath, [path.join(dir, file), ...extra], { encoding: 'utf8' });
    if (res.status !== 0) {
      fail(`abd-helper ${label} failed:\n${res.stdout}\n${res.stderr}`);
    } else {
      const note = /SKIP/.test(res.stdout) ? ' (skipped: no Python 3)' : '';
      ok(`abd-helper ${label} passed${note}`);
    }
  }
}

checkManifests();
checkVersion();
checkSkills();
checkRouter();
checkHelperTests();
checkPublishValidators();

if (failures > 0) {
  console.error(`\nVerification finished with ${failures} failure(s).`);
  process.exit(1);
}

console.log('\nAll ABD-SKILLS verification checks passed.');
