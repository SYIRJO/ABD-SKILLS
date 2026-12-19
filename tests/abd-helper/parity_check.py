"""Re-routes the queries from parity.cjs with the Python helper and writes the results as JSON.

Usage: python parity_check.py <abd_helper.py> <queries.json> <out.json> <repo|installed> <skills-root> [runtime]
"""
import importlib.util
import json
import sys


def main():
    helper_path, queries_path, out_path, mode, skills_root = sys.argv[1:6]
    runtime = sys.argv[6] if len(sys.argv) > 6 else "claude"
    spec = importlib.util.spec_from_file_location("abd_helper_py", helper_path)
    h = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(h)

    if mode == "repo":
        roots = h.default_roots([skills_root], only_explicit=True)
        skills = h.discover(roots, include_self=False)
    else:
        roots = h.default_roots(None, only_explicit=False, runtime=runtime)
        skills = [s for s in h.discover(roots, include_self=False)
                  if h.runtime_of_label(s.root) in ("any", runtime)]

    with open(queries_path, encoding="utf-8") as fh:
        queries = json.load(fh)
    out = []
    for q in queries:
        r = h.route(q, skills, top=3, deep=False)
        out.append({"q": q, "top": [[x["name"], x["score"]] for x in r["results"]],
                    "rec": r["recommendation"]})
    with open(out_path, "w", encoding="utf-8") as fh:
        json.dump({"skills": len(skills), "results": out}, fh, ensure_ascii=False)


if __name__ == "__main__":
    main()
