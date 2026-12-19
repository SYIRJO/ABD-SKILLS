#!/usr/bin/env node
'use strict';
/**
 * Node vs Python parity: both helper implementations must give the same top-3 and recommendation.
 *
 *   node tests/abd-helper/parity.cjs                # repo skills only (CI default)
 *   node tests/abd-helper/parity.cjs --installed    # skills installed on this machine
 *   node tests/abd-helper/parity.cjs --require-python
 *
 * Set PYTHON to a specific interpreter if python3 is not on PATH.
 * Skips (exit 0) when no Python 3 is available, unless --require-python is given.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { helper, HELPER_PY, SKILLS_ROOT, loadCases, loadSkills, descriptionQueries } = require('./lib.cjs');

const args = process.argv.slice(2);
const has = (n) => args.includes(n);
const mode = has('--installed') ? 'installed' : 'repo';
const runtime = 'claude';

function findPython() {
  const candidates = [process.env.PYTHON, ...(process.platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python'])].filter(Boolean);
  for (const cmd of candidates) {
    const r = spawnSync(cmd, ['-c', 'import sys; print(sys.version_info[0])'], { encoding: 'utf8' });
    if (r.status === 0 && String(r.stdout).trim() === '3') return cmd;
  }
  return null;
}

const python = findPython();
if (!python) {
  const msg = 'Python 3 not found';
  if (has('--require-python')) {
    console.error(`FAIL ${msg}`);
    process.exit(1);
  }
  console.log(`SKIP ${msg}; parity not checked`);
  process.exit(0);
}

const skills = loadSkills(mode, runtime);
const { cases, negatives } = loadCases();
const queries = [...new Set([...cases.map((c) => c.q), ...negatives, ...descriptionQueries(skills).map((d) => d.q)])];

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'abd-parity-'));
try {
  const qFile = path.join(tmp, 'queries.json');
  const outFile = path.join(tmp, 'out.json');
  fs.writeFileSync(qFile, JSON.stringify(queries));
  const py = spawnSync(python, ['-I', path.join(__dirname, 'parity_check.py'), HELPER_PY, qFile, outFile, mode, SKILLS_ROOT, runtime], {
    encoding: 'utf8',
  });
  if (py.status !== 0) {
    console.error(`FAIL python run failed:\n${py.stderr}`);
    process.exit(1);
  }
  const pyOut = JSON.parse(fs.readFileSync(outFile, 'utf8'));
  let bad = 0;
  if (pyOut.skills !== skills.length) {
    console.error(`FAIL skill count differs: node=${skills.length} python=${pyOut.skills}`);
    bad += 1;
  }
  queries.forEach((q, i) => {
    const r = helper.route(q, skills, 3, false);
    const node = r.results.map((x) => [x.name, x.score]);
    const p = pyOut.results[i];
    const sameNames = node.map((x) => x[0]).join('|') === p.top.map((x) => x[0]).join('|');
    const sameScores = node.every((x, k) => p.top[k] && Math.abs(x[1] - p.top[k][1]) < 0.6);
    if (!sameNames || !sameScores || (r.recommendation || null) !== (p.rec || null)) {
      bad += 1;
      if (bad <= 10) console.error(`DIFF "${q.slice(0, 70)}" node=${JSON.stringify(node.slice(0, 2))}/${r.recommendation} py=${JSON.stringify(p.top.slice(0, 2))}/${p.rec}`);
    }
  });
  console.log(`abd-helper parity | mode=${mode} | skills=${skills.length} | queries=${queries.length} | mismatches=${bad}`);
  process.exit(bad ? 1 : 0);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
