'use strict';
// Shared helpers for the abd-helper routing tests.
const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '..', '..');
const SKILLS_ROOT = path.join(REPO, 'skills');
const HELPER_JS = path.join(SKILLS_ROOT, 'abd-helper', 'scripts', 'abd_helper.node.js');
const HELPER_PY = path.join(SKILLS_ROOT, 'abd-helper', 'scripts', 'abd_helper.py');
const helper = require(HELPER_JS);

function loadCases() {
  return JSON.parse(fs.readFileSync(path.join(__dirname, 'cases.json'), 'utf8'));
}

/**
 * mode 'repo'      -> only the skills in this repository (deterministic, used by CI).
 * mode 'installed' -> the skills installed for `runtime` on this machine (default claude).
 */
function loadSkills(mode, runtime = 'claude') {
  if (mode === 'repo') {
    return helper.discover(helper.defaultRoots([SKILLS_ROOT], true), false);
  }
  const roots = helper.defaultRoots([], false, runtime);
  return helper
    .discover(roots, false)
    .filter((s) => ['any', runtime].includes(helper.runtimeOfLabel(s.root)));
}

function stripName(text, name) {
  let out = String(text).replace(/\s+/g, ' ');
  for (const word of name.split(/[-_ ]/).filter((w) => w.length > 2)) {
    out = out.replace(new RegExp(`\\b${word}\\b`, 'gi'), ' ');
  }
  return out.replace(/\s+/g, ' ').trim();
}

/** One query per skill, taken from the first sentence of its own description with the skill name removed. */
function descriptionQueries(skills) {
  const out = [];
  for (const s of skills) {
    const first = s.description.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s/)[0];
    const q = stripName(first.slice(0, 220), s.name);
    if (q.split(' ').length >= 3) out.push({ skill: s.name, q });
  }
  return out;
}

module.exports = { REPO, SKILLS_ROOT, HELPER_JS, HELPER_PY, helper, loadCases, loadSkills, descriptionQueries };
