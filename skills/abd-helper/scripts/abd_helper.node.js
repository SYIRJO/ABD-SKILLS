#!/usr/bin/env node
'use strict';

/**
 * abd-helper: score installed agent skills against a task and pick the best.
 *
 * Read-only. Discovers SKILL.md files across Claude Code, OpenCode, and
 * Antigravity skill roots, parses their frontmatter, and ranks them with an
 * IDF-weighted lexical match plus a small intent lexicon.
 *
 * Cross-platform zero-dependency Node.js 18+ implementation (parity with abd_helper.py).
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const VERSION = '1.2.0';

const STOPWORDS = new Set(
  (
    'a about above after again against all am an and any are as at be because been before being below between both but by ' +
    'can cannot could did do does doing down during each few for from further had has have having he her here hers herself ' +
    'him himself his how i if in into is it its itself just me more most my myself no nor not now of off on once only or ' +
    'other our ours ourselves out over own same she should so some such than that the their theirs them themselves then ' +
    'there these they this those through to too under until up very was we were what when where which while who whom why ' +
    'will with would you your yours yourself yourselves use used uses using via per also may might must shall please'
  ).split(/\s+/)
);

const GENERIC = new Set(
  (
    'skill skills agent agents ask asks asked user users work works working help helps need needs want wants make makes ' +
    'made making thing things something anything new current currently really just like get got let lets able around lot ' +
    'write writes writing written read reads reading add adds added adding create creates created creating'
  ).split(/\s+/)
);

const INTENTS = [
  [
    [
      'pentest', 'pen test', 'penetration test', 'security audit', 'security review',
      'vulnerability', 'vulnerabilities', 'exploit', 'owasp', 'harden', 'threat model',
      'idor', 'xss', 'ssrf', 'injection', 'auth bypass',
    ],
    ['security', 'pentest', 'penetration', 'vulnerability', 'exploit', 'owasp', 'audit', 'hardening', 'strix', 'appsec', 'publish'],
    2.6,
  ],
  [
    [
      'bug', 'bugs', 'broken', 'breaks', 'crash', 'crashes', 'failing', 'fails', 'failure',
      'regression', 'debug', 'why is', 'not working', 'unexpected', 'error', 'errors',
      'stack trace', 'exception', 'does nothing', 'nothing happens', 'doesnt work',
      'wont work', 'stopped working', 'not responding', 'hangs', 'freezes', 'freezing',
      'timeout', 'time out', 'times out', 'timing out', 'flaky', 'intermittent',
      'red ci', 'ci is red', 'build is red', 'pipeline fails',
    ],
    ['debugging', 'debug', 'error', 'recovery', 'root', 'cause', 'bug', 'failure', 'regression'],
    2.2,
  ],
  [
    ['refactor', 'simplify', 'cleanup', 'clean up', 'dead code', 'duplication', 'too complex', 'hard to read', 'maintain', 'tech debt', 'technical debt'],
    ['refactor', 'simplification', 'simplify', 'clarity', 'cleanup', 'duplication', 'complexity', 'maintain'],
    2.2,
  ],
  [
    ['test', 'tests', 'testing', 'tdd', 'unit test', 'integration test', 'coverage', 'red green', 'test first', 'test driven'],
    ['test', 'testing', 'tdd', 'coverage', 'red', 'green', 'refactor', 'integration'],
    2.4,
  ],
  [
    ['plan', 'planning', 'breakdown', 'break down', 'roadmap', 'milestone', 'milestones', 'estimate', 'task list', 'tasks', 'sequence', 'order of work'],
    ['planning', 'plan', 'breakdown', 'task', 'tasks', 'milestone', 'estimate', 'sequence'],
    2.0,
  ],
  [
    ['spec', 'specs', 'prd', 'requirements', 'requirement', 'specification', 'clarify', 'acceptance criteria', 'user stories'],
    ['spec', 'specification', 'prd', 'requirements', 'clarify', 'capability'],
    2.2,
  ],
  [
    ['ui', 'ux', 'frontend', 'front end', 'design', 'layout', 'css', 'styling', 'style', 'component', 'responsive', 'accessibility', 'a11y', 'wcag', 'dashboard', 'landing page', 'interface', 'screen', 'form'],
    ['frontend', 'ui', 'ux', 'design', 'layout', 'css', 'responsive', 'accessibility', 'component', 'interface', 'visual'],
    1.8,
  ],
  [
    ['animation', 'animate', 'motion', 'transition', 'transitions', 'gsap', 'scroll trigger', 'scrolltrigger', 'micro interaction', 'easing', 'stagger'],
    ['animation', 'animate', 'motion', 'transition', 'transitions', 'gsap', 'scroll', 'trigger', 'easing', 'stagger'],
    2.2,
  ],
  [
    ['doc', 'docs', 'documentation', 'readme', 'adr', 'decision record', 'architecture decision', 'changelog'],
    ['documentation', 'docs', 'readme', 'adr', 'decision', 'record', 'changelog'],
    2.0,
  ],
  [
    ['review', 'code review', 'review this code', 'review the diff', 'review my code', 'review this pr', 'review this pull request', 'pull request review', 'review before merge', 'review this change', 'pr review', 'look over this diff', 'review this patch'],
    ['review', 'quality', 'code', 'diff', 'pull', 'request', 'maintainability', 'feedback'],
    2.4,
  ],
  [
    ['ci', 'cd', 'pipeline', 'github actions', 'gitlab ci', 'continuous integration', 'continuous deployment', 'quality gate', 'build pipeline', 'workflow automation', 'automate build', 'runner', 'runners'],
    ['ci', 'cd', 'pipeline', 'automation', 'deployment', 'quality', 'gate', 'continuous', 'integration', 'workflow', 'runner'],
    2.6,
  ],
  [
    ['commit', 'commits', 'git', 'branch', 'merge', 'rebase', 'version', 'release', 'tag', 'changelog', 'worktree'],
    ['git', 'commit', 'branch', 'merge', 'rebase', 'pull', 'request', 'version', 'release', 'changelog', 'worktree'],
    2.0,
  ],
  [
    ['deploy', 'deployment', 'ship', 'shipping', 'production', 'prod', 'rollout', 'rollback', 'monitoring', 'go live'],
    ['shipping', 'launch', 'deploy', 'deployment', 'production', 'rollout', 'rollback', 'monitoring'],
    2.2,
  ],
  [
    ['config', 'configuration', 'settings', 'setting', 'env var', 'environment variable', 'path to', 'does not exist', 'executable', 'not found', 'not installed', 'shell executable', 'terminal process', 'failed to launch', 'wrong path', 'missing path', 'powershell', 'pwsh', 'bash path', 'which command'],
    ['debugging', 'debug', 'error', 'recovery', 'configuration', 'environment', 'path', 'settings'],
    2.4,
  ],
  [
    ['performance', 'slow', 'latency', 'optimize', 'optimise', 'profiling', 'profile', 'n+1', 'core web vitals', 'memory', 'bottleneck', 'fps', 'jank'],
    ['performance', 'optimization', 'optimisation', 'latency', 'profiling', 'bottleneck', 'vitals', 'jank'],
    2.2,
  ],
  [
    ['disk space', 'cleanup', 'clean up', 'artifacts', 'build cache', 'junk', 'node_modules', 'target folder', 'free space', 'purge'],
    ['cleanup', 'artifacts', 'cache', 'disk', 'purge', 'junk', 'clean'],
    2.0,
  ],
  [
    ['browser', 'devtools', 'console', 'network tab', 'dom', 'screenshot', 'page load', 'web page', 'click', 'form fill', 'safari', 'chrome', 'firefox', 'edge browser', 'website', 'web app', 'page'],
    ['browser', 'devtools', 'console', 'network', 'dom', 'screenshot', 'web'],
    1.8,
  ],
  [
    ['observability', 'logging', 'logs', 'metrics', 'tracing', 'instrument', 'alert', 'alerting', 'telemetry'],
    ['observability', 'logging', 'metrics', 'tracing', 'instrumentation', 'alerting', 'telemetry'],
    2.0,
  ],
  [
    ['api', 'endpoint', 'rest', 'graphql', 'grpc', 'interface', 'contract', 'schema'],
    ['api', 'endpoint', 'rest', 'graphql', 'grpc', 'interface', 'contract', 'schema'],
    1.6,
  ],
  [
    ['brainstorm', 'idea', 'ideas', 'options', 'explore', 'what if', 'vague', 'think through'],
    ['brainstorm', 'brainstorming', 'idea', 'refine', 'explore', 'options', 'divergent'],
    1.8,
  ],
  [
    ['reverse engineer', 'decompile', 'binary', 'firmware', 'electron app', 'apk', 'disassemble', 'packaged app'],
    ['reverse', 'engineer', 'decompile', 'binary', 'firmware', 'electron', 'apk', 'disassembly'],
    2.4,
  ],
  [
    ['seo', 'search engine', 'core web vitals', 'cwv', 'structured data', 'json ld', 'schema markup', 'robots.txt', 'sitemap', 'geo', 'ai search', 'canonical', 'hreflang'],
    ['seo', 'abd'],
    2.6,
  ],
  [
    ['multi tenant', 'multitenant', 'tenant isolation', 'row level security', 'rls', 'saas isolation', 'tenant onboarding', 'tenant offboarding', 'data residency'],
    ['tenants', 'tenant', 'abd'],
    2.6,
  ],
  [
    ['pre launch', 'release audit', 'production readiness', 'go live audit', 'launch gate', 'full security audit', 'owasp audit', 'publish check'],
    ['publish', 'abd'],
    2.4,
  ],
  [
    ['load test', 'load testing', 'stress test', 'k6', 'qa strategy', 'test pyramid', 'mutation testing', 'chaos engineering', 'contract testing', 'flaky tests'],
    ['test', 'abd'],
    2.4,
  ],
  [
    [
      'system design', 'software architecture', 'architecture review', 'architecture audit',
      'erp', 'modular monolith', 'bounded context', 'bounded contexts', 'double entry',
      'general ledger', 'inventory ledger', 'transactional outbox', 'outbox pattern',
      'saga pattern', 'cqrs', 'capacity planning', 'fiscal period',
    ],
    ['design', 'abd'],
    2.6,
  ],
];

const CONFIDENCE_HIGH = 0.60;
const CONFIDENCE_MEDIUM = 0.40;
const MIN_SCORE = 2.5;

const SECURITY_TERMS = new Set(
  'security secures securing pentest penetration vulnerability vulnerabilities exploit owasp idor xss ssrf injection auth bypass appsec hardening harden threat cve secure audit attacker malicious'.split(/\s+/)
);

const SECURITY_SKILL_MARKERS = ['security', 'pentest', 'strix', 'vulnerab', 'appsec', 'owasp'];

const BROWSER_TERMS = new Set(
  'browser devtools console network dom screenshot page pages website web safari chrome firefox edge click button form forms ui frontend html css responsive render blank scroll viewport tab tabs'.split(/\s+/)
);

// Exact-skill triggers: [phrases, skill name, bonus]. For skills whose name tokens are too generic for NAME_BOOSTS.
const NAME_TRIGGERS = [
  [['before i say', 'claim done', 'mark as done', 'is it done', 'all tests pass', 'before committing', 'verify everything', 'before i claim', 'before declaring'], 'verification-before-completion', 20.0],
  [['new skill', 'create a skill', 'create skill', 'write a skill', 'edit a skill', 'skill authoring'], 'writing-skills', 25.0],
  [['latest docs', 'library docs', 'api docs', 'up to date docs', 'current docs', 'docs for', 'documentation for'], 'context7', 25.0],
  [['sequence animations', 'sequence several animations', 'one after another', 'choreograph', 'keyframes', 'animation sequence'], 'gsap-timeline', 20.0],
  [['scroll animation', 'scroll animations', 'scroll sections', 'scroll triggered', 'parallax', 'pinned section', 'scrub'], 'gsap-scrolltrigger', 20.0],
  [['as a graph', 'knowledge graph', 'code graph', 'codebase graph', 'dependency graph'], 'graphify', 20.0],
  [['fewer tokens', 'less tokens', 'be brief', 'be terse', 'shorter answers', 'just answer', 'talk like caveman'], 'caveman', 25.0],
  [['stress test my plan', 'ask me hard questions', 'grill me', 'challenge my plan', 'poke holes'], 'grill-me', 25.0],
  [['received review', 'review comments', 'review feedback', 'pr feedback', 'address review', 'reviewer comments'], 'receiving-code-review', 20.0],
];

const NAME_BOOSTS = [
  [
    ['github actions', 'gitlab ci', 'ci/cd', 'ci', 'cd', 'continuous integration', 'continuous deployment', 'pipeline', 'quality gate', 'ci is red', 'ci is failing'],
    ['ci', 'cd', 'pipeline', 'automation', 'deployment', 'workflow'],
    10.0,
  ],
  [
    ['accessibility', 'wcag', 'a11y', 'screen reader', 'keyboard navigation'],
    ['a11y', 'accessibility', 'frontend', 'ui', 'design'],
    3.0,
  ],
  [
    ['browser', 'devtools', 'console', 'dom', 'safari', 'chrome', 'firefox', 'screenshot', 'page', 'web app'],
    ['browser', 'devtools'],
    5.0,
  ],
  [
    [
      'seo', 'core web vitals', 'json ld', 'schema markup', 'robots.txt', 'sitemap', 'geo',
    ],
    ['seo'],
    6.0,
  ],
  [
    [
      'e e a t', 'eeat', 'content brief', 'keyword cluster', 'topic cluster', 'sxo', 'search intent',
      'backlink', 'backlinks', 'disavow', 'product page seo', 'image seo', 'seo drift', 'hreflang', 'llms.txt',
      'faq schema', 'faqpage', 'rich result', 'rich results', 'structured data', 'schema.org',
    ],
    ['seo'],
    14.0,
  ],
  [
    ['root cause', 'null pointer', 'stack trace', 'exception', 'crash', 'crashes', 'bug', 'bugs', 'fails', 'failing', 'failure', 'not working', 'broken', 'regression'],
    ['debugging'],
    8.0,
  ],
  [
    ['commit message', 'write a commit', 'write commit', 'commit msg', 'conventional commit', 'conventional commits'],
    ['commit'],
    8.0,
  ],
  [
    ['multi tenant', 'multitenant', 'tenant isolation', 'row level security', 'rls', 'tenant'],
    ['tenants'],
    6.0,
  ],
  [
    ['pre launch', 'production readiness', 'go live', 'publish', 'owasp', 'ready to launch', 'before launch', 'launch readiness', 'secrets'],
    ['publish'],
    4.0,
  ],
  [
    [
      'system design', 'erp', 'modular monolith', 'bounded context', 'bounded contexts',
      'double entry', 'general ledger', 'inventory ledger', 'transactional outbox',
      'outbox pattern', 'saga pattern', 'cqrs', 'architecture audit', 'architecture plan',
    ],
    ['design'],
    6.0,
  ],
];

const RUNTIMES = ['claude', 'opencode', 'antigravity'];

function runtimeOfLabel(label) {
  const l = String(label || '').toLowerCase();
  if (l.startsWith('explicit:')) return 'any';
  if (l.includes('claude')) return 'claude';
  if (l.includes('opencode')) return 'opencode';
  if (l.includes('.gemini') || l.includes('antigravity') || l.includes('.agents') || l.includes('agents-global')) return 'antigravity';
  return 'any';
}

function detectRuntime(explicit) {
  const e = String(explicit || process.env.ABD_HELPER_RUNTIME || '').toLowerCase();
  if (e === 'any' || RUNTIMES.includes(e)) return e;
  const here = __dirname.replace(/\\/g, '/').toLowerCase();
  if (here.includes('/.claude/')) return 'claude';
  if (here.includes('/opencode/')) return 'opencode';
  if (here.includes('/.gemini/') || here.includes('/.agents/')) return 'antigravity';
  return 'any';
}

function clean(text) {
  return String(text || '')
    .replace(/\ufeff/g, ' ')
    .replace(/[_-]/g, ' ')
    .toLowerCase()
    .replace(/[^0-9a-z+#.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalize(text) {
  return ' ' + clean(text) + ' ';
}

function tokenize(text) {
  const out = [];
  for (const raw of clean(text).split(' ')) {
    if (!raw) continue;
    const tok = raw.replace(/^\.+|\.+$/g, '');
    if (tok.length < 2 || STOPWORDS.has(tok) || GENERIC.has(tok)) continue;
    out.push(tok);
  }
  return out;
}

function buildPhrases(text) {
  const toks = tokenize(text).filter((t) => t.length >= 4);
  const phrases = new Set();
  for (let i = 0; i < toks.length - 1; i += 1) {
    phrases.add(`${toks[i]} ${toks[i + 1]}`);
  }
  return phrases;
}

function readFrontmatter(filePath) {
  let text = '';
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch {
    return { name: '', description: '', body: '' };
  }
  text = text.replace(/^\ufeff/, '');
  if (!text.startsWith('---')) {
    return { name: '', description: '', body: text };
  }
  const lines = text.split(/\r?\n/);
  let end = -1;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === '---') {
      end = i;
      break;
    }
  }
  if (end === -1) {
    return { name: '', description: '', body: text };
  }

  const meta = {};
  let key = null;
  for (let i = 1; i < end; i += 1) {
    const line = lines[i];
    if (!line.trim()) continue;
    const m = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (m && !/^[ \t]/.test(line)) {
      key = m[1].toLowerCase();
      let value = m[2].trim();
      if (value === '>' || value === '|' || value === '>-' || value === '|-') {
        value = '';
      }
      meta[key] = value;
    } else if (key && /^[ \t]/.test(line)) {
      meta[key] = `${meta[key] || ''} ${line.trim()}`.trim();
    }
  }

  const unquote = (v) => String(v || '').trim().replace(/^["']|["']$/g, '');
  const name = unquote(meta.name);
  const description = unquote(meta.description).replace(/\s+/g, ' ');
  const body = lines.slice(end + 1).join('\n');
  return { name, description, body };
}

function expandUser(p) {
  if (!p) return p;
  if (p === '~') return os.homedir();
  if (p.startsWith('~/') || p.startsWith('~\\')) {
    return path.join(os.homedir(), p.slice(2));
  }
  return p;
}

function defaultRoots(explicitRoots = [], onlyExplicit = false, runtime = 'any') {
  const cwd = process.cwd();
  const home = os.homedir();
  const candidates = onlyExplicit
    ? []
    : [
        ['project/.agents', path.join(cwd, '.agents', 'skills')],
        ['project/.opencode', path.join(cwd, '.opencode', 'skills')],
        ['project/.claude', path.join(cwd, '.claude', 'skills')],
        ['project/.gemini', path.join(cwd, '.gemini', 'skills')],
        ['project/.superpowers', path.join(cwd, '.superpowers', 'skills')],
        ['claude-global', path.join(home, '.claude', 'skills')],
        ['opencode-global', path.join(home, '.config', 'opencode', 'skills')],
        ['antigravity-global', path.join(home, '.gemini', 'config', 'skills')],
        ['agents-global', path.join(home, '.agents', 'skills')],
      ];
  const extra = (explicitRoots || []).map((r) => [`explicit:${r}`, path.resolve(expandUser(r))]);
  // Current-runtime roots first so a skill installed in several agents resolves to the local copy.
  const ordered = candidates
    .map((c, i) => [c, i])
    .sort((a, b) => (runtimeOfLabel(a[0][0]) === runtime ? 0 : 1) - (runtimeOfLabel(b[0][0]) === runtime ? 0 : 1) || a[1] - b[1])
    .map(([c]) => c);
  const all = [...extra, ...ordered];
  return all.filter(([, p]) => {
    try {
      return fs.statSync(p).isDirectory();
    } catch {
      return false;
    }
  });
}

function walkSkillFiles(rootDir, currentDir = rootDir, depth = 0, out = []) {
  if (depth > 4) return out;
  let entries;
  try {
    entries = fs.readdirSync(currentDir, { withFileTypes: true });
  } catch {
    return out;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory() || entry.isSymbolicLink()) {
      let isDir = entry.isDirectory();
      if (!isDir) {
        try {
          isDir = fs.statSync(full).isDirectory();
        } catch {
          isDir = false;
        }
      }
      if (isDir) {
        walkSkillFiles(rootDir, full, depth + 1, out);
      }
    } else if (entry.isFile() && entry.name === 'SKILL.md') {
      out.push(full);
    }
  }
  return out;
}

function discover(roots, includeSelf = false) {
  const seenPaths = new Set();
  const seenNames = new Set();
  const skills = [];

  for (let rootIndex = 0; rootIndex < roots.length; rootIndex += 1) {
    const [label, rootPath] = roots[rootIndex];
    const files = walkSkillFiles(rootPath).sort((a, b) => a.localeCompare(b));
    for (const filePath of files) {
      let resolved;
      try {
        resolved = fs.realpathSync(filePath);
      } catch {
        continue;
      }
      if (seenPaths.has(resolved)) continue;
      const relParts = path.relative(rootPath, filePath).split(path.sep);
      if (relParts.length > 4) continue;

      const parsed = readFrontmatter(filePath);
      let name = parsed.name || path.basename(path.dirname(filePath));
      const desc = parsed.description;
      if (!includeSelf && name.toLowerCase() === 'abd-helper') continue;
      if (!desc && !includeSelf) continue;
      if (seenNames.has(name.toLowerCase())) continue;

      seenPaths.add(resolved);
      seenNames.add(name.toLowerCase());
      skills.push({
        name,
        description: desc,
        path: filePath,
        root: label,
        body: parsed.body,
        priority: rootIndex,
        name_tokens: tokenize(name).filter((t) => t !== 'helper'),
        desc_tokens: tokenize(desc),
        phrases: buildPhrases(desc),
      });
    }
  }

  return skills;
}

function matchKey(profile, token) {
  if (Object.prototype.hasOwnProperty.call(profile, token)) {
    return token;
  }
  let best = null;
  for (const key of Object.keys(profile)) {
    if (token.length >= 4 && key.startsWith(token)) {
      if (best === null || key.length < best.length) best = key;
    } else if (key.length >= 4 && token.startsWith(key)) {
      if (best === null || key.length > best.length) best = key;
    }
  }
  return best;
}

function tokenRelated(tokens, token) {
  for (const candidate of tokens) {
    if (candidate === token) return true;
    if (token.length >= 4 && candidate.startsWith(token)) return true;
    if (candidate.length >= 4 && token.startsWith(candidate)) return true;
  }
  return false;
}

function intentAnchored(skill, targets) {
  for (const target of targets) {
    for (const name of skill.name_tokens) {
      if (target === name) return true;
      if (target.length >= 4 && name.startsWith(target)) return true;
      if (name.length >= 4 && target.startsWith(name)) return true;
    }
  }
  return false;
}

function applyGate(name, taskTokens, taskNorm, total) {
  const lowered = name.toLowerCase();
  if (SECURITY_SKILL_MARKERS.some((m) => lowered.includes(m))) {
    if (![...taskTokens].some((t) => SECURITY_TERMS.has(t))) {
      return [total * 0.15, 'security-skill-without-security-task'];
    }
  }
  if (lowered.includes('browser') && ![...taskTokens].some((t) => BROWSER_TERMS.has(t))) {
    return [total * 0.25, 'browser-skill-without-browser-task'];
  }
  if (lowered.startsWith('requesting-code-review')) {
    const requestPhrases = [
      'request a review', 'request review', 'request a code review',
      'ask for a review', 'ask for review', 'ask for a code review',
      'get a review', 'review request',
    ];
    if (!requestPhrases.some((p) => taskNorm.includes(` ${p} `))) {
      return [total * 0.30, 'requesting-skill-without-request-task'];
    }
  }
  const DEPLOY_TERMS = new Set('deploy deployment ship shipping production prod rollout rollback monitoring staging release'.split(/\s+/));
  if (lowered.includes('shipping') || lowered.includes('launch')) {
    const ERROR_CONTEXT = new Set('error errors failed failure crash process executable path does exist missing broken'.split(/\s+/));
    const hasErr = [...taskTokens].some((t) => ERROR_CONTEXT.has(t));
    const hasDep = [...taskTokens].some((t) => DEPLOY_TERMS.has(t));
    if (hasErr && !hasDep) {
      return [total * 0.15, 'shipping-skill-but-error-context'];
    }
  }
  if (lowered.startsWith('speckit') && !taskTokens.has('speckit')) {
    return [total * 0.30, 'speckit-skill-without-speckit-task'];
  }
  // Caveman Cloud / meta skills only on explicit request; the everyday ones (commit, review, explore) route normally.
  const CAVEMAN_EVERYDAY = new Set(['caveman-commit', 'caveman-review', 'caveman-explore']);
  if (lowered.startsWith('caveman') && lowered !== 'caveman' && !CAVEMAN_EVERYDAY.has(lowered) && !taskTokens.has('caveman')) {
    return [total * 0.20, 'caveman-skill-without-caveman-task'];
  }
  if (lowered === 'setup-pre-commit' && !['hook', 'hooks', 'husky', 'staged', 'precommit', 'pre'].some((t) => taskTokens.has(t))) {
    return [total * 0.30, 'pre-commit-setup-without-hook-task'];
  }
  if (lowered === 'skill-test' && !taskTokens.has('skill') && !taskTokens.has('skills')) {
    return [total * 0.25, 'skill-test-without-skill-task'];
  }
  if (lowered === 'webapp-testing' && ![...taskTokens].some((t) => BROWSER_TERMS.has(t) || t === 'playwright')) {
    return [total * 0.30, 'webapp-testing-without-web-task'];
  }
  if (lowered.startsWith('ponytail') && !taskTokens.has('ponytail')) {
    return [total * 0.20, 'ponytail-skill-without-ponytail-task'];
  }
  if (lowered === 'abd-design') {
    const VISUAL_UI_TERMS = new Set('ui ux css tailwind wcag a11y accessibility animation gsap typography palette landing pixel figma'.split(/\s+/));
    const SYS_ARCH_TERMS = new Set('system architecture erp monolith microservice microservices ledger outbox saga cqrs bounded backend database schema concurrency nfr capacity inventory accounting fiscal'.split(/\s+/));
    const hasVisual = [...taskTokens].some((t) => VISUAL_UI_TERMS.has(t));
    const hasSysArch = [...taskTokens].some((t) => SYS_ARCH_TERMS.has(t));
    if (hasVisual && !hasSysArch) {
      return [total * 0.20, 'system-design-skill-on-visual-ui-task'];
    }
  }
  return [total, null];
}

class Router {
  constructor(skills, deep = false) {
    this.skills = skills;
    this.deep = deep;
    this.n = Math.max(1, skills.length);
    this.df = Object.create(null);
    for (const skill of skills) {
      const unique = new Set([...skill.name_tokens, ...skill.desc_tokens]);
      for (const tok of unique) {
        this.df[tok] = (this.df[tok] || 0) + 1;
      }
    }
    this.idf = Object.create(null);
    for (const [tok, count] of Object.entries(this.df)) {
      this.idf[tok] = Math.log((this.n + 1) / (count + 1)) + 1.0;
    }
    this.maxDf = Math.max(1, Math.floor(this.n * 0.45));
  }

  idfOf(tok) {
    return Object.prototype.hasOwnProperty.call(this.idf, tok)
      ? this.idf[tok]
      : Math.log(this.n + 1) + 1.0;
  }

  profileOf(skill) {
    const weights = Object.create(null);
    for (const tok of skill.name_tokens) {
      weights[tok] = Math.max(weights[tok] || 0, 3.0);
    }
    for (const tok of skill.desc_tokens) {
      if (skill.name_tokens.length > 0) {
        weights[tok] = Math.max(weights[tok] || 0, 1.2);
      }
    }
    if (this.deep && skill.body) {
      for (const tok of tokenize(skill.body.slice(0, 4000))) {
        if (!Object.prototype.hasOwnProperty.call(weights, tok)) {
          weights[tok] = 0.5;
        }
      }
    }
    return weights;
  }

  score(task, skill) {
    const taskNorm = normalize(task);
    const taskTokens = tokenize(task);
    const taskCounts = Object.create(null);
    for (const t of taskTokens) {
      taskCounts[t] = (taskCounts[t] || 0) + 1;
    }
    const taskTokenKeys = Object.keys(taskCounts);
    const profile = this.profileOf(skill);
    const matched = new Set();

    let total = 0.0;
    for (const [tok, count] of Object.entries(taskCounts)) {
      const key = matchKey(profile, tok);
      if (key !== null) {
        const q = this.idfOf(key) * (1.0 + 0.20 * Math.min(count, 4));
        total += q * profile[key];
        matched.add(key);
      }
    }

    for (const phrase of skill.phrases) {
      if (taskNorm.includes(` ${phrase} `)) {
        const parts = phrase.split(' ');
        if (parts.every((p) => (this.df[p] || 0) <= this.maxDf)) {
          const avgIdf = parts.reduce((acc, p) => acc + this.idfOf(p), 0) / parts.length;
          total += 1.5 * avgIdf;
          for (const p of parts) matched.add(p);
        }
      }
    }

    const intents = [];
    for (const [triggers, targets, weight] of INTENTS) {
      if (!intentAnchored(skill, targets)) continue;
      const triggerHit = triggers.find((t) => taskNorm.includes(` ${t} `));
      if (triggerHit) {
        let hit = 0;
        const hitKeys = new Set();
        for (const target of targets) {
          const key = matchKey(profile, target);
          if (key !== null) {
            hit += this.idfOf(key) * profile[key];
            hitKeys.add(key);
          }
        }
        if (hit > 0) {
          total += Math.min(14.0, weight * hit * 0.35);
          intents.push(triggerHit);
          matched.add(triggerHit);
          for (const k of hitKeys) {
            if (tokenRelated(taskTokenKeys, k)) matched.add(k);
          }
        }
      }
    }

    for (const [triggers, nameTargets, bonus] of NAME_BOOSTS) {
      const triggerHit = triggers.find((t) => taskNorm.includes(` ${t} `));
      if (triggerHit) {
        const hits = nameTargets.filter((t) => skill.name_tokens.includes(t)).length;
        if (hits > 0) {
          total += Math.min(3 * bonus, bonus * hits);
          matched.add(triggerHit);
          for (const t of nameTargets) {
            if (skill.name_tokens.includes(t) && tokenRelated(taskTokenKeys, t)) {
              matched.add(t);
            }
          }
        }
      }
    }

    for (const [triggers, skillName, bonus] of NAME_TRIGGERS) {
      if (skill.name.toLowerCase() === skillName) {
        const hit = triggers.find((t) => taskNorm.includes(` ${t} `));
        if (hit) {
          total += bonus;
          matched.add(hit);
        }
      }
    }

    const nameNorm = normalize(skill.name).trim();
    if (nameNorm && taskNorm.includes(` ${nameNorm} `)) {
      total += 20.0;
    }

    const [gatedTotal, gated] = applyGate(skill.name, new Set(taskTokenKeys), taskNorm, total);
    total = gatedTotal;
    if (gated) intents.push(`gated:${gated}`);

    return {
      score: total,
      matched: [...matched].sort(),
      intents,
    };
  }
}

function confidenceOf(results) {
  if (!results.length) return 0.0;
  const top = results[0].score;
  const second = results.length > 1 ? results[1].score : 0.0;
  if (top <= 0) return 0.0;
  const margin = (top - second) / top;
  const strength = Math.min(1.0, top / 18.0);
  const coverage = Math.min(1.0, results[0].matched.length / 6.0);
  return Math.max(0.0, Math.min(1.0, 0.50 * strength + 0.25 * coverage + 0.25 * margin));
}

function confidenceLabel(conf) {
  if (conf >= CONFIDENCE_HIGH) return 'high';
  if (conf >= CONFIDENCE_MEDIUM) return 'medium';
  return 'low';
}

// Arabic request terms -> English routing hints (the router matches Latin tokens only).
const AR_HINTS = [[["سيو","تحسين محركات البحث","محركات البحث"],"seo search engine optimization"],
  [["سرعة الموقع","سرعه الموقع","بطء الموقع","بطيء"],"page speed core web vitals performance"],
  [["فحص امني","فحص أمني","ثغرات","ثغره","اختراق","حماية","أمان","امان"],"security audit vulnerability pentest"],
  [["قبل النشر","قبل الاطلاق","قبل الإطلاق","قبل الرفع","جاهزية الإطلاق"],"pre launch publish go live"],
  [["اختبارات","جودة","ضمان الجودة","خطة اختبار"],"test testing qa strategy"],
  [["كتابة اختبار","اكتب اختبار","اختبار وحدة"],"write tests tdd unit test"],
  [["فشل","فاشل","خطأ","اخطاء","أخطاء","عطل","لا يعمل","لا تعمل","السبب","مشكلة"],"bug failing error root cause debug"],
  [["خطة تنفيذ","خطه تنفيذ","خطة العمل","خطة"],"implementation plan"],
  [["تصميم نظام","معمارية","نظام محاسبي","دفتر الاستاذ","دفتر الأستاذ","مخزون"],"system design architecture ledger erp"],
  [["المستأجرين","مستأجر","متعدد المستأجرين","مستاجرين"],"multi tenant tenant isolation saas"],
  [["واجهة المستخدم","واجهه المستخدم","واجهة","تصميم الواجهة"],"ui user interface design polish frontend"],
  [["مراجعة الكود","مراجعه الكود","مراجعة كود"],"code review"],
  [["اعادة هيكلة","إعادة هيكلة","تنظيف الكود","تبسيط الكود"],"refactor cleanup simplify"],
  [["توثيق","وثيقة","دليل المستخدم"],"documentation docs"],
  [["تحسين الأداء","تحسين الاداء","الأداء","الاداء"],"performance optimization profiling"],
  [["قاعدة بيانات","قاعده بيانات","قواعد البيانات"],"database schema sql"],
  [["عصف ذهني","أفكار","افكار","متطلبات"],"brainstorm ideas requirements"],
  [["مهارة جديدة","سكيل جديد","انشاء مهارة","إنشاء مهارة"],"create new skill writing skills"],
  [["شريحة","شرائح","عرض تقديمي"],"slides presentation deck"],
  [["ترجمة","عربي","rtl","من اليمين لليسار"],"localization rtl arabic"],
  [["تقرير","تقارير"],"report"],
  [["رسالة التزام","رسالة commit","كوميت"],"commit message"],
 [["رفعه","رفع الكود","للسيرفر","السيرفر","الاستضافة"],"pre launch publish deploy security"],
 [["التمرير","تمرير","حركات","انيميشن","حركة","تحريك"],"animation scroll gsap"],
 [["تدقيق","مراجعة"],"audit review"],
 [["امني","أمني","امنيه","أمنية"],"security"],
 [["ترتيب","جوجل","قوقل","محرك بحث","ظهور الموقع"],"seo ranking google search"],
 [["الشركات","العملاء","عزل"],"tenant isolation customers multi tenant"],
 [["تحمل","ضغط","حمل"],"load stress performance test"],
 [["صلح","اصلح","أصلح","إصلاح"],"fix bug"],
 [["حسابات","محاسبة","قيود","مخزون"],"accounting ledger inventory system design"],
  [["فرع","دمج","pull request","طلب دمج"],"branch merge pull request"],
  [["بحث","ابحث"],"research search"]];

function arNormalize(t) {
  return String(t || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase();
}

const THESAURUS = [[["load time","loads slowly","slow to load","takes seconds","page speed","slow page","slow website","slow site","lighthouse","pagespeed","slow loading"],"core web vitals seo performance page speed"],
  [["per customer","per company","per client","each customer","each company","customer data","separate database","schema per","shared database","my customers"],"multi tenant tenant isolation saas"],
  [["break down","breakdown","split this","large task","big task","step by step plan","roadmap"],"implementation plan tasks"],
  [["short answer","no fluff","shorter","concise","tldr","less verbose","terse answers"],"brief terse tokens caveman"],
  [["written by chatgpt","sounds like ai","ai generated text","ai sounding","robotic","written by ai","sounds robotic","ai tone"],"humanizer rewrite prose ai writing"],
  [["design doc","design document","technical spec","proposal","rfc"],"documentation coauthoring spec doc"],
  [["on scroll","when scrolling","while scrolling","scroll effect","scroll effects"],"scrolltrigger scroll animation gsap"]];

function augmentArabic(task) {
  const extra = [];
  if (/[\u0600-\u06FF]/.test(task)) {
    const norm = arNormalize(task);
    for (const [keys, english] of AR_HINTS) {
      if (keys.some((k) => norm.includes(arNormalize(k)))) extra.push(english);
    }
  }
  // General concept thesaurus: maps everyday phrasing to routing keywords.
  const flat = ' ' + String(task).toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  for (const [phrases, english] of THESAURUS) {
    if (phrases.some((p) => flat.includes(' ' + p + ' '))) extra.push(english);
  }
  return extra.length ? task + ' ' + extra.join(' ') : task;
}

function route(task, skills, top = 3, deep = false) {
  const scoreText = augmentArabic(task);
  const router = new Router(skills, deep);
  const results = skills.map((skill) => {
    const scored = router.score(scoreText, skill);
    return {
      name: skill.name,
      score: Math.round(scored.score * 100) / 100,
      matched: scored.matched,
      intents: scored.intents,
      path: skill.path,
      root: skill.root,
      priority: skill.priority,
      description: skill.description,
    };
  });

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
  });

  const filtered = results.filter((r) => r.score > 0).slice(0, Math.max(1, top));
  let conf = confidenceOf(filtered);
  if (filtered.length && filtered[0].matched.length <= 1 && filtered[0].score < 12.0) {
    conf = Math.min(conf, 0.30);
  }
  let recommendation = null;
  const strongEnough =
    filtered.length > 0 && (filtered[0].matched.length >= 2 || filtered[0].score >= 12.0);
  if (filtered.length && strongEnough && filtered[0].score >= MIN_SCORE && conf >= 0.30) {
    recommendation = filtered[0].name;
  }

  return {
    version: VERSION,
    task,
    confidence: Math.round(conf * 1000) / 1000,
    confidence_label: confidenceLabel(conf),
    recommendation,
    results: filtered,
    skill_count: skills.length,
  };
}

function renderMarkdown(report, explain = false) {
  const lines = ['## abd-helper routing', ''];
  let task = report.task.replace(/\n/g, ' ').trim();
  if (task.length > 240) task = task.slice(0, 237) + '...';
  lines.push(`Task: \`${task}\``, '');

  if (!report.results.length) {
    lines.push('No skill matched the task vocabulary.', '');
    lines.push(
      '**No confident match.** Ask one clarifying question about the goal, or use `brainstorming` for a vague task, then re-run the helper.',
      ''
    );
    lines.push(`Skills scanned: ${report.skill_count}`);
    return lines.join('\n');
  }

  lines.push('| # | Skill | Score | Why |');
  lines.push('|---|-------|-------|-----|');
  report.results.forEach((item, idx) => {
    const why = item.matched.slice(0, 8);
    const whyText = why.length ? why.join(', ') : 'weak intent signal';
    lines.push(`| ${idx + 1} | \`${item.name}\` | ${item.score.toFixed(2)} | ${whyText} |`);
  });
  lines.push('');

  if (report.recommendation && report.confidence_label === 'low') {
    lines.push(
      `**Weak match:** \`${report.recommendation}\` - confidence low (${report.confidence.toFixed(2)}). Confirm this fits the task, or ask one clarifying question before loading.`
    );
  } else if (report.recommendation) {
    lines.push(
      `**Route to:** \`${report.recommendation}\` - confidence ${report.confidence_label} (${report.confidence.toFixed(2)}). Load that skill before continuing.`
    );
  } else {
    lines.push(
      '**No confident match.** Ask one clarifying question about the goal, or use `brainstorming` for a vague task, then re-run the helper.'
    );
  }

  const alternates = report.results.slice(1).map((r) => r.name);
  if (alternates.length) {
    lines.push('', `Alternates: ${alternates.map((a) => `\`${a}\``).join(', ')}`);
  }

  if (explain) {
    lines.push('', '### Scoring detail', '');
    for (const item of report.results) {
      lines.push(
        `- \`${item.name}\`: score ${item.score.toFixed(2)}; matched [${item.matched.join(', ') || '-'}]; intents [${item.intents.join(', ') || '-'}]; source \`${item.root}\``
      );
    }
  }

  if (report.elsewhere && report.elsewhere.length) {
    lines.push('', `Installed only for other agents (not loadable in ${report.runtime}): ${report.elsewhere.map((r) => `\`${r.name}\``).join(', ')}`);
  }
  lines.push('', `Skills scanned: ${report.skill_count} (runtime: ${report.runtime})`);
  return lines.join('\n');
}

function parseArgs(argv) {
  const opts = {
    top: 3,
    json: false,
    list: false,
    explain: false,
    roots: [],
    onlyRoot: false,
    contextFiles: [],
    stdin: false,
    deep: false,
    includeSelf: false,
    version: false,
    runtime: '',
    allRuntimes: false,
    help: false,
    task: [],
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') opts.help = true;
    else if (arg === '--version' || arg === '-v') opts.version = true;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--list') opts.list = true;
    else if (arg === '--explain') opts.explain = true;
    else if (arg === '--stdin') opts.stdin = true;
    else if (arg === '--deep') opts.deep = true;
    else if (arg === '--include-self') opts.includeSelf = true;
    else if (arg === '--only-root') opts.onlyRoot = true;
    else if (arg === '--all-runtimes') opts.allRuntimes = true;
    else if (arg === '--runtime' && i + 1 < argv.length) opts.runtime = argv[++i];
    else if (arg.startsWith('--runtime=')) opts.runtime = arg.slice(10);
    else if (arg === '--top' && i + 1 < argv.length) {
      opts.top = Number.parseInt(argv[++i], 10) || 3;
    } else if (arg.startsWith('--top=')) {
      opts.top = Number.parseInt(arg.slice(6), 10) || 3;
    } else if (arg === '--root' && i + 1 < argv.length) {
      opts.roots.push(argv[++i]);
    } else if (arg.startsWith('--root=')) {
      opts.roots.push(arg.slice(7));
    } else if (arg === '--context-file' && i + 1 < argv.length) {
      opts.contextFiles.push(argv[++i]);
    } else if (arg.startsWith('--context-file=')) {
      opts.contextFiles.push(arg.slice(15));
    } else {
      opts.task.push(arg);
    }
  }

  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.version) {
    console.log(`abd-helper ${VERSION}`);
    return 0;
  }
  if (opts.help) {
    console.log(
      [
        'usage: abd_helper.node.js [--version] [--top N] [--json] [--list] [--explain] [--runtime claude|opencode|antigravity|any] [--all-runtimes] [--root PATH] [--context-file FILE] [--stdin] [--deep] [--include-self] [task ...]',
        '',
        'Route a task to the best installed agent skill (Claude Code / OpenCode / Antigravity).',
      ].join('\n')
    );
    return 0;
  }

  const runtime = opts.allRuntimes ? 'any' : detectRuntime(opts.runtime);
  const roots = defaultRoots(opts.roots, opts.onlyRoot, runtime);
  const allSkills = discover(roots, opts.includeSelf).sort((a, b) =>
    a.name.toLowerCase().localeCompare(b.name.toLowerCase())
  );
  const inRuntime = (s) => runtime === 'any' || ['any', runtime].includes(runtimeOfLabel(s.root));
  const skills = allSkills.filter(inRuntime);
  const elsewhere = allSkills.filter((s) => !inRuntime(s));

  if (opts.list) {
    if (!skills.length) {
      console.log('No skills discovered.');
      return 1;
    }
    console.log(`${skills.length} skills usable in runtime '${runtime}' (+${elsewhere.length} installed only for other agents), ${roots.length} roots`);
    for (const [rootLabel] of roots) {
      const group = allSkills
        .filter((s) => s.root === rootLabel)
        .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
      if (!group.length) continue;
      console.log(`\n[${rootLabel}]${inRuntime({ root: rootLabel }) ? '' : '  (other agent: not loadable here)'}`);
      for (const skill of group) {
        console.log(`  ${skill.name.padEnd(42)} ${skill.description.slice(0, 90)}`);
      }
    }
    return 0;
  }

  const taskParts = [...opts.task];
  for (const cf of opts.contextFiles) {
    try {
      taskParts.push(fs.readFileSync(cf, 'utf8'));
    } catch (err) {
      console.error(`warning: could not read ${cf}: ${err.message}`);
    }
  }

  if (opts.stdin || (!taskParts.length && !process.stdin.isTTY)) {
    try {
      const stdinData = fs.readFileSync(0, 'utf8').trim();
      if (stdinData) taskParts.push(stdinData);
    } catch {
      // Ignore closed/empty stdin
    }
  }

  const task = taskParts
    .map((p) => String(p || '').trim())
    .filter(Boolean)
    .join(' ');

  if (!task) {
    console.error('error: no task text. Pass it as an argument, --context-file, or --stdin.');
    return 2;
  }

  const report = route(task, skills, Math.max(1, opts.top), opts.deep);
  report.runtime = runtime;
  report.elsewhere = [];
  if (elsewhere.length) {
    // Score everything in one IDF space; flag only when an other-agent skill beats the local winner.
    const globalReport = route(task, allSkills, Math.max(3, opts.top), opts.deep);
    const localTop = report.results.length ? report.results[0].score : 0;
    report.elsewhere = globalReport.results
      .filter((r) => !inRuntime({ root: r.root }) && r.score >= MIN_SCORE)
      .filter((r) => !report.results.length || r.score > localTop * 1.5)
      .slice(0, 2)
      .map((r) => ({ name: r.name, score: r.score, root: r.root }));
    // A far stronger match that only exists for another agent means the local pick is a weak fit.
    if (report.elsewhere.length && report.results.length && report.elsewhere[0].score > localTop * 4) {
      report.confidence = Math.min(report.confidence, 0.35);
      report.confidence_label = 'low';
    }
  }
  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(renderMarkdown(report, opts.explain));
  }
  return report.recommendation ? 0 : 3;
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = {
  augmentArabic,
  runtimeOfLabel,
  detectRuntime,
  discover,
  defaultRoots,
  route,
  renderMarkdown,
  tokenize,
  readFrontmatter,
};
