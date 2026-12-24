#!/usr/bin/env python3
"""abd-helper: score installed agent skills against a task and pick the best.

Read-only. Discovers SKILL.md files in the Claude Code, OpenCode, and Antigravity
skill roots, parses their frontmatter, and ranks them with an IDF-weighted
lexical match plus a small intent lexicon.
"""

import argparse
import json
import math
import os
import re
import sys
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

VERSION = "1.3.1"

STOPWORDS = frozenset(
    """
a about above after again against all am an and any are as at be because been before being below between both but by
can cannot could did do does doing down during each few for from further had has have having he her here hers herself
him himself his how i if in into is it its itself just me more most my myself no nor not now of off on once only or
other our ours ourselves out over own same she should so some such than that the their theirs them themselves then
there these they this those through to too under until up very was we were what when where which while who whom why
will with would you your yours yourself yourselves use used uses using via per also may might must shall please
""".split()
)

# Words that say nothing about which skill a task needs.
GENERIC = frozenset(
    """
skill skills agent agents ask asks asked user users work works working help helps need needs want wants make makes
made making thing things something anything new current currently really just like get got let lets able around lot
write writes writing written read reads reading add adds added adding create creates created creating
""".split()
)

# Task vocabulary -> skill vocabulary. Triggers are matched as normalized
# substrings; targets are matched against the skill profile.
INTENTS = [
    (
        ["pentest", "pen test", "penetration test", "security audit", "security review",
         "vulnerability", "vulnerabilities", "exploit", "owasp", "harden", "threat model",
         "idor", "xss", "ssrf", "injection", "auth bypass"],
        ["security", "pentest", "penetration", "vulnerability", "exploit", "owasp",
         "audit", "hardening", "strix", "appsec", "publish"],
        2.6,
    ),
    (
        ["bug", "bugs", "broken", "breaks", "crash", "crashes", "failing", "fails", "failure",
         "regression", "debug", "why is", "not working", "unexpected", "error", "errors",
         "stack trace", "exception", "does nothing", "nothing happens", "doesn't work",
         "doesnt work", "wont work", "won't work", "stopped working", "not responding",
         "hangs", "freezes", "freezing", "timeout", "time out", "times out", "timing out",
         "flaky", "intermittent", "red ci", "ci is red", "build is red", "pipeline fails"],
        ["debugging", "debug", "error", "recovery", "root", "cause", "bug", "failure", "regression"],
        2.2,
    ),
    (
        ["refactor", "simplify", "cleanup", "clean up", "dead code", "duplication",
         "too complex", "hard to read", "maintain", "tech debt", "technical debt"],
        ["refactor", "simplification", "simplify", "clarity", "cleanup", "duplication",
         "complexity", "maintain"],
        2.2,
    ),
    (
        ["test", "tests", "testing", "tdd", "unit test", "integration test", "coverage",
         "red green", "test first", "test driven"],
        ["test", "testing", "tdd", "coverage", "red", "green", "refactor", "integration"],
        2.4,
    ),
    (
        ["plan", "planning", "breakdown", "break down", "roadmap", "milestone", "milestones",
         "estimate", "task list", "tasks", "sequence", "order of work"],
        ["planning", "plan", "breakdown", "task", "tasks", "milestone", "estimate", "sequence"],
        2.0,
    ),
    (
        ["spec", "specs", "prd", "requirements", "requirement", "specification", "clarify",
         "acceptance criteria", "user stories"],
        ["spec", "specification", "prd", "requirements", "clarify", "capability"],
        2.2,
    ),
    (
        ["ui", "ux", "frontend", "front end", "design", "layout", "css", "styling", "style",
         "component", "responsive", "accessibility", "a11y", "wcag", "dashboard", "landing page",
         "interface", "screen", "form"],
        ["frontend", "ui", "ux", "design", "layout", "css", "responsive", "accessibility",
         "component", "interface", "visual"],
        1.8,
    ),
    (
        ["animation", "animate", "motion", "transition", "transitions", "gsap", "scroll trigger",
         "scrolltrigger", "micro interaction", "easing", "stagger"],
        ["animation", "animate", "motion", "transition", "transitions", "gsap", "scroll",
         "trigger", "easing", "stagger"],
        2.2,
    ),
    (
        ["doc", "docs", "documentation", "readme", "adr", "decision record", "architecture decision",
         "changelog"],
        ["documentation", "docs", "readme", "adr", "decision", "record", "changelog"],
        2.0,
    ),
    (
        ["review", "code review", "review this code", "review the diff", "review my code",
         "review this pr", "review this pull request", "pull request review",
         "review before merge", "review this change", "pr review", "look over this diff",
         "review this patch"],
        ["review", "quality", "code", "diff", "pull", "request", "maintainability", "feedback"],
        2.4,
    ),
    (
        ["ci", "cd", "pipeline", "github actions", "gitlab ci", "continuous integration",
         "continuous deployment", "quality gate", "build pipeline", "workflow automation",
         "automate build", "runner", "runners"],
        ["ci", "cd", "pipeline", "automation", "deployment", "quality", "gate", "continuous",
         "integration", "workflow", "runner"],
        2.6,
    ),
    (
        ["commit", "commits", "git", "branch", "merge", "rebase",
         "version", "release", "tag", "changelog", "worktree"],
        ["git", "commit", "branch", "merge", "rebase", "pull", "request", "version",
         "release", "changelog", "worktree"],
        2.0,
    ),
    (
        ["deploy", "deployment", "ship", "shipping", "production", "prod", "rollout",
         "rollback", "monitoring", "go live"],
        ["shipping", "launch", "deploy", "deployment", "production", "rollout", "rollback",
         "monitoring"],
        2.2,
    ),
    (
        ["config", "configuration", "settings", "setting", "env var", "environment variable",
         "path to", "does not exist", "executable", "not found", "not installed",
         "shell executable", "terminal process", "failed to launch", "wrong path",
         "missing path", "powershell", "pwsh", "bash path", "which command"],
        ["debugging", "debug", "error", "recovery", "configuration", "environment", "path",
         "settings"],
        2.4,
    ),
    (
        ["performance", "slow", "latency", "optimize", "optimise", "profiling", "profile",
         "n+1", "core web vitals", "memory", "bottleneck", "fps", "jank"],
        ["performance", "optimization", "optimisation", "latency", "profiling", "bottleneck",
         "vitals", "jank"],
        2.2,
    ),
    (
        ["disk space", "cleanup", "clean up", "artifacts", "build cache", "junk", "node_modules",
         "target folder", "free space", "purge"],
        ["cleanup", "artifacts", "cache", "disk", "purge", "junk", "clean"],
        2.0,
    ),
    (
        ["browser", "devtools", "console", "network tab", "dom", "screenshot", "page load",
         "web page", "click", "form fill", "safari", "chrome", "firefox", "edge browser",
         "website", "web app", "page"],
        ["browser", "devtools", "console", "network", "dom", "screenshot", "web"],
        1.8,
    ),
    (
        ["observability", "logging", "logs", "metrics", "tracing", "instrument", "alert",
         "alerting", "telemetry"],
        ["observability", "logging", "metrics", "tracing", "instrumentation", "alerting",
         "telemetry"],
        2.0,
    ),
    (
        ["api", "endpoint", "rest", "graphql", "grpc", "interface", "contract", "schema"],
        ["api", "endpoint", "rest", "graphql", "grpc", "interface", "contract", "schema"],
        1.6,
    ),
    (
        ["brainstorm", "idea", "ideas", "options", "explore", "what if", "vague", "think through"],
        ["brainstorm", "brainstorming", "idea", "refine", "explore", "options", "divergent"],
        1.8,
    ),
    (
        ["reverse engineer", "decompile", "binary", "firmware", "electron app", "apk", "disassemble",
         "packaged app"],
        ["reverse", "engineer", "decompile", "binary", "firmware", "electron", "apk",
         "disassembly"],
        2.4,
    ),
    (
        ["seo", "search engine", "core web vitals", "cwv", "structured data", "json ld", "schema markup",
         "robots.txt", "sitemap", "geo", "ai search", "canonical", "hreflang"],
        ["seo", "abd"],
        2.6,
    ),
    (
        ["multi tenant", "multitenant", "tenant isolation", "row level security", "rls",
         "saas isolation", "tenant onboarding", "tenant offboarding", "data residency"],
        ["tenants", "tenant", "abd"],
        2.6,
    ),
    (
        ["pre launch", "release audit", "production readiness", "go live audit", "launch gate",
         "full security audit", "owasp audit", "publish check"],
        ["publish", "abd"],
        2.4,
    ),
    (
        ["load test", "load testing", "stress test", "k6", "qa strategy", "test pyramid",
         "mutation testing", "chaos engineering", "contract testing", "flaky tests"],
        ["test", "abd"],
        2.4,
    ),
    (
        ["system design", "software architecture", "architecture review", "architecture audit",
         "erp", "modular monolith", "bounded context", "bounded contexts", "double entry",
         "general ledger", "inventory ledger", "transactional outbox", "outbox pattern",
         "saga pattern", "cqrs", "capacity planning", "fiscal period"],
        ["design", "abd"],
        2.6,
    ),
]

CONFIDENCE_HIGH = 0.60
CONFIDENCE_MEDIUM = 0.40
MIN_SCORE = 2.5

SECURITY_TERMS = frozenset(
    """
security secures securing pentest penetration vulnerability vulnerabilities exploit owasp idor xss ssrf injection
auth bypass appsec hardening harden threat cve secure audit attacker malicious
""".split()
)

SECURITY_SKILL_MARKERS = ("security", "pentest", "strix", "vulnerab", "appsec", "owasp")

BROWSER_TERMS = frozenset(
    """
browser devtools console network dom screenshot page pages website web safari chrome firefox edge click button
form forms ui frontend html css responsive render blank scroll viewport tab tabs
""".split()
)

# Phrases that point so directly at a skill family that the skill's own name
# should settle the tie even when its description is long and generic.
# Exact-skill triggers: (phrases, skill name, bonus). For skills whose name tokens are too generic for NAME_BOOSTS.
NAME_TRIGGERS = [
    (["before i say", "claim done", "mark as done", "is it done", "all tests pass", "before committing",
      "verify everything", "before i claim", "before declaring"], "verification-before-completion", 20.0),
    (["new skill", "create a skill", "create skill", "write a skill", "edit a skill", "skill authoring"],
     "writing-skills", 25.0),
    (["latest docs", "library docs", "api docs", "up to date docs", "current docs", "docs for",
      "documentation for"], "context7", 25.0),
    (["sequence animations", "sequence several animations", "one after another", "choreograph", "keyframes", "animation sequence"], "gsap-timeline", 20.0),
    (["scroll animation", "scroll animations", "scroll sections", "scroll triggered", "parallax", "pinned section", "scrub"], "gsap-scrolltrigger", 20.0),
    (["as a graph", "knowledge graph", "code graph", "codebase graph", "dependency graph"], "graphify", 20.0),
    (["fewer tokens", "less tokens", "be brief", "be terse", "shorter answers", "just answer", "talk like caveman"], "caveman", 25.0),
    (["stress test my plan", "ask me hard questions", "grill me", "challenge my plan", "poke holes"], "grill-me", 25.0),
    (["received review", "review comments", "review feedback", "pr feedback", "address review", "reviewer comments"], "receiving-code-review", 20.0),
]

NAME_BOOSTS = [
    (
        ["github actions", "gitlab ci", "ci/cd", "ci", "cd", "continuous integration",
         "continuous deployment", "pipeline", "quality gate", "ci is red", "ci is failing"],
        ["ci", "cd", "pipeline", "automation", "deployment", "workflow"],
        10.0,
    ),
    (
        ["accessibility", "wcag", "a11y", "screen reader", "keyboard navigation"],
        ["a11y", "accessibility", "frontend", "ui", "design"],
        3.0,
    ),
    (
        ["browser", "devtools", "console", "dom", "safari", "chrome", "firefox",
         "screenshot", "page", "web app"],
        ["browser", "devtools"],
        5.0,
    ),
    (
        ["seo", "core web vitals", "json ld", "schema markup", "robots.txt", "sitemap", "geo"],
        ["seo"],
        6.0,
    ),
     (
        ["e e a t", "eeat", "content brief", "keyword cluster", "topic cluster", "sxo", "search intent",
         "backlink", "backlinks", "disavow", "product page seo", "image seo", "seo drift", "hreflang", "llms.txt",
         "faq schema", "faqpage", "rich result", "rich results", "structured data", "schema.org"],
        ["seo"],
        14.0,
    ),
    (
        ["root cause", "null pointer", "stack trace", "exception", "crash", "crashes", "bug", "bugs", "fails",
         "failing", "failure", "not working", "broken", "regression"],
        ["debugging"],
        8.0,
    ),
    (
        ["commit message", "write a commit", "write commit", "commit msg", "conventional commit", "conventional commits"],
        ["commit"],
        8.0,
    ),
   (
        ["multi tenant", "multitenant", "tenant isolation", "row level security", "rls", "tenant"],
        ["tenants"],
        6.0,
    ),
    (
        ["pre launch", "production readiness", "go live", "publish", "owasp", "ready to launch", "before launch", "launch readiness", "secrets"],
        ["publish"],
        4.0,
    ),
    (
        ["system design", "erp", "modular monolith", "bounded context", "bounded contexts",
         "double entry", "general ledger", "inventory ledger", "transactional outbox",
         "outbox pattern", "saga pattern", "cqrs", "architecture audit", "architecture plan"],
        ["design"],
        6.0,
    ),
]


def match_key(profile, token):
    """Prefix-aware lookup so test/tests/testing and debug/debugging meet."""
    if token in profile:
        return token
    best = None
    for key in profile:
        if len(token) >= 4 and key.startswith(token):
            if best is None or len(key) < len(best):
                best = key
        elif len(key) >= 4 and token.startswith(key):
            if best is None or len(key) > len(best):
                best = key
    return best


def token_related(tokens, token):
    for candidate in tokens:
        if candidate == token:
            return True
        if len(token) >= 4 and candidate.startswith(token):
            return True
        if len(candidate) >= 4 and token.startswith(candidate):
            return True
    return False


def intent_anchored(skill, targets):
    """Only let an intent boost skills whose own name belongs to that domain.

    Without this, a CI task boosts every skill that happens to mention
    "integration" or "quality" in its description.
    """
    names = skill.name_tokens
    for target in targets:
        for name in names:
            if target == name:
                return True
            if len(target) >= 4 and name.startswith(target):
                return True
            if len(name) >= 4 and target.startswith(name):
                return True
    return False


def apply_gate(name, task_tokens, task_norm, total):
    lowered = name.lower()
    if any(marker in lowered for marker in SECURITY_SKILL_MARKERS):
        if not (task_tokens & SECURITY_TERMS):
            return total * 0.15, "security-skill-without-security-task"
    if "browser" in lowered and not (task_tokens & BROWSER_TERMS):
        return total * 0.25, "browser-skill-without-browser-task"
    if lowered.startswith("requesting-code-review"):
        request_phrases = ("request a review", "request review", "request a code review",
                           "ask for a review", "ask for review", "ask for a code review",
                           "get a review", "review request")
        if not any((" " + phrase + " ") in task_norm for phrase in request_phrases):
            return total * 0.30, "requesting-skill-without-request-task"
    DEPLOY_TERMS = frozenset(
        "deploy deployment ship shipping production prod rollout rollback monitoring staging release".split()
    )
    if "shipping" in lowered or "launch" in lowered:
        ERROR_CONTEXT = frozenset(
            "error errors failed failure crash process executable path does exist missing broken".split()
        )
        if (task_tokens & ERROR_CONTEXT) and not (task_tokens & DEPLOY_TERMS):
            return total * 0.15, "shipping-skill-but-error-context"
    if lowered.startswith("speckit") and "speckit" not in task_tokens:
        return total * 0.30, "speckit-skill-without-speckit-task"
    # Caveman Cloud / meta skills only on explicit request; everyday ones (commit, review, explore) route normally.
    if (lowered.startswith("caveman") and lowered != "caveman" and lowered not in ("caveman-commit", "caveman-review", "caveman-explore")
            and "caveman" not in task_tokens):
        return total * 0.20, "caveman-skill-without-caveman-task"
    if lowered == "setup-pre-commit" and not any(t in task_tokens for t in ("hook", "hooks", "husky", "staged", "precommit", "pre")):
        return total * 0.30, "pre-commit-setup-without-hook-task"
    if lowered == "skill-test" and "skill" not in task_tokens and "skills" not in task_tokens:
        return total * 0.25, "skill-test-without-skill-task"
    if lowered == "webapp-testing" and not any((t in BROWSER_TERMS or t == "playwright") for t in task_tokens):
        return total * 0.30, "webapp-testing-without-web-task"
    if lowered.startswith("ponytail") and "ponytail" not in task_tokens:
        return total * 0.20, "ponytail-skill-without-ponytail-task"
    if lowered == "abd-design":
        visual_ui_terms = frozenset(
            "ui ux css tailwind wcag a11y accessibility animation gsap typography palette landing pixel figma".split()
        )
        sys_arch_terms = frozenset(
            "system architecture erp monolith microservice microservices ledger outbox saga cqrs bounded backend database schema concurrency nfr capacity inventory accounting fiscal".split()
        )
        if (task_tokens & visual_ui_terms) and not (task_tokens & sys_arch_terms):
            return total * 0.20, "system-design-skill-on-visual-ui-task"
    return total, None


@dataclass
class Skill:
    name: str
    description: str
    path: Path
    root: str
    body: str = ""
    priority: int = 0
    name_tokens: list = field(default_factory=list)
    desc_tokens: list = field(default_factory=list)
    phrases: set = field(default_factory=set)


def clean(text):
    text = text.replace("\ufeff", " ").replace("_", " ").replace("-", " ")
    text = re.sub(r"[^0-9A-Za-z+#.]+", " ", text.lower())
    return re.sub(r"\s+", " ", text).strip()


def normalize(text):
    return " " + clean(text) + " "


def tokenize(text):
    out = []
    for raw in clean(text).split():
        tok = raw.strip(".")
        if len(tok) < 2 or tok in STOPWORDS or tok in GENERIC:
            continue
        out.append(tok)
    return out


def read_frontmatter(path):
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return "", "", ""
    text = text.lstrip("\ufeff")
    if not text.startswith("---"):
        return "", "", text
    lines = text.splitlines()
    end = None
    for i in range(1, len(lines)):
        if lines[i].strip() == "---":
            end = i
            break
    if end is None:
        return "", "", text
    meta = {}
    key = None
    for line in lines[1:end]:
        if not line.strip():
            continue
        m = re.match(r"^([A-Za-z0-9_-]+)\s*:\s*(.*)$", line)
        if m and not line.startswith((" ", "\t")):
            key = m.group(1).lower()
            value = m.group(2).strip()
            if value in (">", "|", ">-", "|-"):
                value = ""
            meta[key] = value
        elif key and line.startswith((" ", "\t")):
            meta[key] = (meta.get(key, "") + " " + line.strip()).strip()
    name = meta.get("name", "").strip().strip("\"'")
    desc = meta.get("description", "").strip().strip("\"'")
    desc = re.sub(r"\s+", " ", desc)
    body = "\n".join(lines[end + 1:])
    return name, desc, body


RUNTIMES = ("claude", "opencode", "antigravity")


def runtime_of_label(label):
    l = str(label or "").lower()
    if l.startswith("explicit:"):
        return "any"
    if "claude" in l:
        return "claude"
    if "opencode" in l:
        return "opencode"
    if ".gemini" in l or "antigravity" in l or ".agents" in l or "agents-global" in l:
        return "antigravity"
    return "any"


def detect_runtime(explicit=None):
    e = str(explicit or os.environ.get("ABD_HELPER_RUNTIME") or "").lower()
    if e == "any" or e in RUNTIMES:
        return e
    here = str(Path(__file__).resolve()).replace("\\", "/").lower()
    if "/.claude/" in here:
        return "claude"
    if "/opencode/" in here:
        return "opencode"
    if "/.gemini/" in here or "/.agents/" in here:
        return "antigravity"
    return "any"


def default_roots(explicit=None, only_explicit=False, runtime="any"):
    cwd = Path.cwd()
    home = Path.home()
    candidates = [] if only_explicit else [
        ("project/.agents", cwd / ".agents" / "skills"),
        ("project/.opencode", cwd / ".opencode" / "skills"),
        ("project/.claude", cwd / ".claude" / "skills"),
        ("project/.gemini", cwd / ".gemini" / "skills"),
        ("project/.superpowers", cwd / ".superpowers" / "skills"),
        ("opencode-global", home / ".config" / "opencode" / "skills"),
        ("antigravity-global", home / ".gemini" / "config" / "skills"),
        ("claude-global", home / ".claude" / "skills"),
        ("agents-global", home / ".agents" / "skills"),
    ]
    # Current-runtime roots first so a skill installed in several agents resolves to the local copy.
    candidates = sorted(candidates, key=lambda c: 0 if runtime_of_label(c[0]) == runtime else 1)
    if explicit:
        extra = [(f"explicit:{p}", Path(os.path.expandvars(os.path.expanduser(p)))) for p in explicit]
        candidates = extra + candidates
    return [(label, p) for label, p in candidates if p.is_dir()]


def find_skill_files(root, max_depth=4):
    """All SKILL.md under root, following symlinked skill folders (as the Node version does)."""
    found = []
    root = Path(root)
    base = len(root.parts)
    for dirpath, dirnames, filenames in os.walk(root, followlinks=True):
        depth = len(Path(dirpath).parts) - base
        if depth >= max_depth:
            dirnames[:] = []
        if "SKILL.md" in filenames:
            found.append(Path(dirpath) / "SKILL.md")
        dirnames[:] = [d for d in dirnames if d not in (".git", "node_modules")]
    return sorted(found)


def discover(roots, include_self=False):
    seen_paths = set()
    seen_names = set()
    skills = []
    for root_index, (label, root) in enumerate(roots):
        try:
            files = find_skill_files(root)
        except OSError:
            continue
        for path in files:
            try:
                resolved = path.resolve()
            except OSError:
                continue
            if resolved in seen_paths:
                continue
            rel = path.relative_to(root)
            if len(rel.parts) > 4:
                continue
            name, desc, body = read_frontmatter(path)
            if not name:
                name = path.parent.name
            if not include_self and name.lower() == "abd-helper":
                continue
            if not desc and not include_self:
                continue
            if name.lower() in seen_names:
                continue
            seen_paths.add(resolved)
            seen_names.add(name.lower())
            skill = Skill(name=name, description=desc, path=path, root=label, body=body,
                          priority=root_index)
            skill.name_tokens = [t for t in tokenize(name) if t not in {"helper"}]
            skill.desc_tokens = tokenize(desc)
            skill.phrases = build_phrases(desc)
            skills.append(skill)
    return skills


def build_phrases(text):
    toks = [t for t in tokenize(text) if len(t) >= 4]
    return {" ".join(toks[i:i + 2]) for i in range(len(toks) - 1)}


class Router:
    def __init__(self, skills, deep=False):
        self.skills = skills
        self.deep = deep
        self.n = max(1, len(skills))
        self.df = Counter()
        for skill in skills:
            for tok in set(skill.name_tokens) | set(skill.desc_tokens):
                self.df[tok] += 1
        self.idf = {
            tok: math.log((self.n + 1) / (count + 1)) + 1.0
            for tok, count in self.df.items()
        }
        self.max_df = max(1, int(self.n * 0.45))

    def idf_of(self, tok):
        return self.idf.get(tok, math.log(self.n + 1) + 1.0)

    def profiles(self, skill):
        weights = Counter()
        for tok in skill.name_tokens:
            weights[tok] = max(weights[tok], 3.0)
        for tok in skill.desc_tokens:
            if skill.name_tokens:
                weights[tok] = max(weights[tok], 1.2)
        if self.deep and skill.body:
            for tok in tokenize(skill.body[:4000]):
                if tok not in weights:
                    weights[tok] = 0.5
        return weights

    def score(self, task, skill):
        task_norm = normalize(task)
        task_tokens = tokenize(task)
        task_counts = Counter(task_tokens)
        profile = self.profiles(skill)
        matched = set()

        total = 0.0
        for tok, count in task_counts.items():
            key = match_key(profile, tok)
            if key is not None:
                q = self.idf_of(key) * (1.0 + 0.20 * min(count, 4))
                total += q * profile[key]
                matched.add(key)

        for phrase in skill.phrases:
            if " " + phrase + " " in task_norm:
                parts = phrase.split()
                if all(self.df.get(p, 0) <= self.max_df for p in parts):
                    total += 1.5 * sum(self.idf_of(p) for p in parts) / len(parts)
                    matched.update(parts)

        intents = []
        for triggers, targets, weight in INTENTS:
            if not intent_anchored(skill, targets):
                continue
            trigger_hit = next((t for t in triggers if (" " + t + " ") in task_norm), None)
            if trigger_hit is not None:
                hit = 0
                hit_keys = set()
                for target in targets:
                    key = match_key(profile, target)
                    if key is not None:
                        hit += self.idf_of(key) * profile[key]
                        hit_keys.add(key)
                if hit:
                    total += min(14.0, weight * hit * 0.35)
                    intents.append(trigger_hit)
                    matched.add(trigger_hit)
                    matched.update(k for k in hit_keys if token_related(task_counts, k))

        for triggers, name_targets, bonus in NAME_BOOSTS:
            trigger_hit = next((t for t in triggers if (" " + t + " ") in task_norm), None)
            if trigger_hit is not None:
                hits = sum(1 for t in name_targets if t in skill.name_tokens)
                if hits:
                    total += min(3 * bonus, bonus * hits)
                    matched.add(trigger_hit)
                    matched.update(t for t in name_targets
                                   if t in skill.name_tokens and token_related(task_counts, t))

        for trig_phrases, trig_skill, trig_bonus in NAME_TRIGGERS:
            if skill.name.lower() == trig_skill:
                hit = next((t for t in trig_phrases if " " + t + " " in task_norm), None)
                if hit:
                    total += trig_bonus
                    matched.add(hit)

        name_norm = normalize(skill.name)
        if " " + name_norm.strip() + " " in task_norm:
            total += 20.0

        total, gated = apply_gate(skill.name, set(task_counts), task_norm, total)
        if gated:
            intents.append("gated:" + gated)

        return total, matched, intents


def confidence_of(results):
    if not results:
        return 0.0
    top = results[0]["score"]
    second = results[1]["score"] if len(results) > 1 else 0.0
    if top <= 0:
        return 0.0
    margin = (top - second) / top
    strength = min(1.0, top / 18.0)
    coverage = min(1.0, len(results[0]["matched"]) / 6.0)
    return max(0.0, min(1.0, 0.50 * strength + 0.25 * coverage + 0.25 * margin))


def label(conf):
    if conf >= CONFIDENCE_HIGH:
        return "high"
    if conf >= CONFIDENCE_MEDIUM:
        return "medium"
    return "low"


# Arabic request terms -> English routing hints (the router matches Latin tokens only).
AR_HINTS = [    (["سيو","تحسين محركات البحث","محركات البحث"], "seo search engine optimization"),
    (["سرعة الموقع","سرعه الموقع","بطء الموقع","بطيء"], "page speed core web vitals performance"),
    (["فحص امني","فحص أمني","ثغرات","ثغره","اختراق","حماية","أمان","امان"], "security audit vulnerability pentest"),
    (["قبل النشر","قبل الاطلاق","قبل الإطلاق","قبل الرفع","جاهزية الإطلاق"], "pre launch publish go live"),
    (["اختبارات","جودة","ضمان الجودة","خطة اختبار"], "test testing qa strategy"),
    (["كتابة اختبار","اكتب اختبار","اختبار وحدة"], "write tests tdd unit test"),
    (["فشل","فاشل","خطأ","اخطاء","أخطاء","عطل","لا يعمل","لا تعمل","السبب","مشكلة"], "bug failing error root cause debug"),
    (["خطة تنفيذ","خطه تنفيذ","خطة العمل","خطة"], "implementation plan"),
    (["تصميم نظام","معمارية","نظام محاسبي","دفتر الاستاذ","دفتر الأستاذ","مخزون"], "system design architecture ledger erp"),
    (["المستأجرين","مستأجر","متعدد المستأجرين","مستاجرين"], "multi tenant tenant isolation saas"),
    (["واجهة المستخدم","واجهه المستخدم","واجهة","تصميم الواجهة"], "ui user interface design polish frontend"),
    (["مراجعة الكود","مراجعه الكود","مراجعة كود"], "code review"),
    (["اعادة هيكلة","إعادة هيكلة","تنظيف الكود","تبسيط الكود"], "refactor cleanup simplify"),
    (["توثيق","وثيقة","دليل المستخدم"], "documentation docs"),
    (["تحسين الأداء","تحسين الاداء","الأداء","الاداء"], "performance optimization profiling"),
    (["قاعدة بيانات","قاعده بيانات","قواعد البيانات"], "database schema sql"),
    (["عصف ذهني","أفكار","افكار","متطلبات"], "brainstorm ideas requirements"),
    (["مهارة جديدة","سكيل جديد","انشاء مهارة","إنشاء مهارة"], "create new skill writing skills"),
    (["شريحة","شرائح","عرض تقديمي"], "slides presentation deck"),
    (["ترجمة","عربي","rtl","من اليمين لليسار"], "localization rtl arabic"),
    (["تقرير","تقارير"], "report"),
    (["رسالة التزام","رسالة commit","كوميت"], "commit message"),
    (["رفعه","رفع الكود","للسيرفر","السيرفر","الاستضافة"], "pre launch publish deploy security"),
    (["التمرير","تمرير","حركات","انيميشن","حركة","تحريك"], "animation scroll gsap"),
    (["تدقيق","مراجعة"], "audit review"),
    (["امني","أمني","امنيه","أمنية"], "security"),
    (["ترتيب","جوجل","قوقل","محرك بحث","ظهور الموقع"], "seo ranking google search"),
    (["الشركات","العملاء","عزل"], "tenant isolation customers multi tenant"),
    (["تحمل","ضغط","حمل"], "load stress performance test"),
    (["صلح","اصلح","أصلح","إصلاح"], "fix bug"),
    (["حسابات","محاسبة","قيود","مخزون"], "accounting ledger inventory system design"),
    (["فرع","دمج","pull request","طلب دمج"], "branch merge pull request"),
    (["بحث","ابحث"], "research search")]


def ar_normalize(text):
    text = re.sub("[\u064b-\u065f\u0670\u0640]", "", str(text or ""))
    text = re.sub("[أإآٱ]", "ا", text)
    return text.replace("ى", "ي").replace("ة", "ه").lower()


THESAURUS = [
    (["load time","loads slowly","slow to load","takes seconds","page speed","slow page","slow website","slow site","lighthouse","pagespeed","slow loading"], "core web vitals seo performance page speed"),
    (["per customer","per company","per client","each customer","each company","customer data","separate database","schema per","shared database","my customers"], "multi tenant tenant isolation saas"),
    (["break down","breakdown","split this","large task","big task","step by step plan","roadmap"], "implementation plan tasks"),
    (["short answer","no fluff","shorter","concise","tldr","less verbose","terse answers"], "brief terse tokens caveman"),
    (["written by chatgpt","sounds like ai","ai generated text","ai sounding","robotic","written by ai","sounds robotic","ai tone"], "humanizer rewrite prose ai writing"),
    (["design doc","design document","technical spec","proposal","rfc"], "documentation coauthoring spec doc"),
    (["on scroll","when scrolling","while scrolling","scroll effect","scroll effects"], "scrolltrigger scroll animation gsap"),
]


def augment_arabic(task):
    extra = []
    if re.search("[\u0600-\u06ff]", task):
        norm = ar_normalize(task)
        extra = [english for keys, english in AR_HINTS if any(ar_normalize(k) in norm for k in keys)]
    # General concept thesaurus: maps everyday phrasing to routing keywords.
    flat = " " + re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", str(task).lower())).strip() + " "
    extra += [english for phrases, english in THESAURUS if any(" " + ph + " " in flat for ph in phrases)]
    return task + " " + " ".join(extra) if extra else task


def route(task, skills, top=3, deep=False):
    score_text = augment_arabic(task)
    router = Router(skills, deep=deep)
    results = []
    for skill in skills:
        score, matched, intents = router.score(score_text, skill)
        results.append(
            {
                "name": skill.name,
                "score": round(score, 2),
                "matched": sorted(matched),
                "intents": intents,
                "path": str(skill.path),
                "root": skill.root,
                "priority": skill.priority,
                "description": skill.description,
            }
        )
    results.sort(key=lambda item: (-item["score"], item["priority"], item["name"].lower()))
    results = [item for item in results if item["score"] > 0]
    trimmed = results[:top]
    conf = confidence_of(trimmed)
    if trimmed and len(trimmed[0]["matched"]) <= 1 and trimmed[0]["score"] < 12.0:
        conf = min(conf, 0.30)
    recommended = None
    strong_enough = False
    if trimmed:
        strong_enough = len(trimmed[0]["matched"]) >= 2 or trimmed[0]["score"] >= 12.0
    if trimmed and strong_enough and trimmed[0]["score"] >= MIN_SCORE and conf >= 0.30:
        recommended = trimmed[0]["name"]
    return {
        "version": VERSION,
        "task": task,
        "confidence": round(conf, 3),
        "confidence_label": label(conf),
        "recommendation": recommended,
        "results": trimmed,
        "skill_count": len(skills),
    }


def render_markdown(report, explain=False):
    lines = []
    lines.append("## abd-helper routing")
    lines.append("")
    task = report["task"].replace("\n", " ").strip()
    if len(task) > 240:
        task = task[:237] + "..."
    lines.append("Task: `" + task + "`")
    lines.append("")
    if not report["results"]:
        lines.append("No skill matched the task vocabulary.")
        lines.append("")
        lines.append(
            "**No confident match.** Ask one clarifying question about the goal, or use "
            "`using-agent-skills` / `brainstorming` for a vague task, then re-run the helper."
        )
        lines.append("")
        lines.append("Skills scanned: {}".format(report["skill_count"]))
        return "\n".join(lines)
    lines.append("| # | Skill | Score | Why |")
    lines.append("|---|-------|-------|-----|")
    for i, item in enumerate(report["results"], 1):
        why = item["matched"][:8]
        why_text = ", ".join(why) if why else "weak intent signal"
        lines.append("| {} | `{}` | {:.2f} | {} |".format(i, item["name"], item["score"], why_text))
    lines.append("")
    if report["recommendation"] and report["confidence_label"] == "low":
        lines.append(
            "**Weak match:** `{}` - confidence low ({:.2f}). Confirm this fits the task, "
            "or ask one clarifying question before loading.".format(
                report["recommendation"], report["confidence"]
            )
        )
    elif report["recommendation"]:
        lines.append(
            "**Route to:** `{}` - confidence {} ({:.2f}). Load it with the skill tool before continuing.".format(
                report["recommendation"], report["confidence_label"], report["confidence"]
            )
        )
    else:
        lines.append(
            "**No confident match.** Ask one clarifying question about the goal, or use "
            "`using-agent-skills` / `brainstorming` for a vague task, then re-run the helper."
        )
    alternates = [r["name"] for r in report["results"][1:]]
    if alternates:
        lines.append("")
        lines.append("Alternates: " + ", ".join("`" + a + "`" for a in alternates))
    if explain:
        lines.append("")
        lines.append("### Scoring detail")
        lines.append("")
        for item in report["results"]:
            lines.append(
                "- `{}`: score {:.2f}; matched [{}]; intents [{}]; source `{}`".format(
                    item["name"], item["score"],
                    ", ".join(item["matched"]) or "-",
                    ", ".join(item["intents"]) or "-",
                    item["root"],
                )
            )
    if report.get("elsewhere"):
        lines.append("")
        lines.append("Installed only for other agents (not loadable in {}): {}".format(
            report.get("runtime", "any"), ", ".join("`" + r["name"] + "`" for r in report["elsewhere"])))
    lines.append("")
    lines.append("Skills scanned: {} (runtime: {})".format(report["skill_count"], report.get("runtime", "any")))
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(
        prog="abd_helper.py",
        description="Route a task to the best installed agent skill (Claude Code / OpenCode / Antigravity).",
    )
    parser.add_argument("--version", "-v", action="version", version="abd-helper " + VERSION)
    parser.add_argument("task", nargs="*", help="Task text. Omit to read --context-file or stdin.")
    parser.add_argument("--top", type=int, default=3, help="Number of candidates (default 3).")
    parser.add_argument("--json", action="store_true", help="Emit JSON instead of Markdown.")
    parser.add_argument("--list", action="store_true", help="List discovered skills and exit.")
    parser.add_argument("--explain", action="store_true", help="Show scoring detail.")
    parser.add_argument("--root", action="append", default=None,
                        help="Extra skill root to scan (repeatable, prepended to the defaults).")
    parser.add_argument("--only-root", action="store_true",
                        help="Scan only --root paths and skip default global/project roots.")
    parser.add_argument("--context-file", action="append", default=None,
                        help="Append file contents to the task (repeatable).")
    parser.add_argument("--stdin", action="store_true", help="Read task text from stdin.")
    parser.add_argument("--deep", action="store_true", help="Include SKILL.md body text in scoring.")
    parser.add_argument("--include-self", action="store_true", help="Allow abd-helper to match itself.")
    parser.add_argument("--runtime", default="", help="claude | opencode | antigravity | any (default: auto-detect).")
    parser.add_argument("--all-runtimes", action="store_true", help="Route across skills of every agent, not only the current one.")
    args = parser.parse_args(argv)

    runtime = "any" if args.all_runtimes else detect_runtime(args.runtime)
    roots = default_roots(args.root, only_explicit=args.only_root, runtime=runtime)
    all_skills = discover(roots, include_self=args.include_self)
    all_skills.sort(key=lambda s: s.name.lower())

    def in_runtime(label):
        return runtime == "any" or runtime_of_label(label) in ("any", runtime)

    skills = [s for s in all_skills if in_runtime(s.root)]
    elsewhere = [s for s in all_skills if not in_runtime(s.root)]

    if args.list:
        if not skills:
            print("No skills discovered.")
            return 1
        print("{} skills usable in runtime '{}' (+{} installed only for other agents), {} roots".format(
            len(skills), runtime, len(elsewhere), len(roots)))
        for root_label, _root_path in roots:
            group = sorted((s for s in all_skills if s.root == root_label), key=lambda s: s.name.lower())
            if not group:
                continue
            print("\n[{}]{}".format(root_label, "" if in_runtime(root_label) else "  (other agent: not loadable here)"))
            for skill in group:
                print("  {:<42} {}".format(skill.name, skill.description[:90]))
        return 0

    task_parts = list(args.task)
    for path in args.context_file or []:
        try:
            task_parts.append(Path(path).read_text(encoding="utf-8", errors="replace"))
        except OSError as exc:
            print("warning: could not read {}: {}".format(path, exc), file=sys.stderr)
    if args.stdin or not task_parts:
        data = sys.stdin.read().strip()
        if data:
            task_parts.append(data)
    task = " ".join(part.strip() for part in task_parts if part and part.strip())
    if not task:
        print("error: no task text. Pass it as an argument, --context-file, or --stdin.", file=sys.stderr)
        return 2

    report = route(task, skills, top=max(1, args.top), deep=args.deep)
    report["runtime"] = runtime
    report["elsewhere"] = []
    if elsewhere:
        # Score everything in one IDF space; flag only when an other-agent skill clearly beats the local winner.
        global_report = route(task, all_skills, top=max(3, args.top), deep=args.deep)
        local_top = report["results"][0]["score"] if report["results"] else 0
        report["elsewhere"] = [
            {"name": r["name"], "score": r["score"], "root": r["root"]}
            for r in global_report["results"]
            if not in_runtime(r["root"]) and r["score"] >= MIN_SCORE
            and (not report["results"] or r["score"] > local_top * 1.5)
        ][:2]
        if report["elsewhere"] and report["results"] and report["elsewhere"][0]["score"] > local_top * 4:
            report["confidence"] = min(report["confidence"], 0.35)
            report["confidence_label"] = "low"

    if args.json:
        print(json.dumps(report, indent=2, ensure_ascii=False))
    else:
        print(render_markdown(report, explain=args.explain))
    return 0 if report["recommendation"] else 3


if __name__ == "__main__":
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except AttributeError:
        pass
    try:
        code = main()
        sys.stdout.flush()
    except OSError as exc:
        # Reading a closed pipe (head, Select-Object -First) is not an error.
        if getattr(exc, "errno", None) in (22, 32):
            code = 0
        else:
            raise
    sys.exit(code)
