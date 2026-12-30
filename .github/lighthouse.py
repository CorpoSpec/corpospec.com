"""Audit the built pages on loopback. Keep reports and the browser profile local."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread

DIST = Path(__file__).resolve().parents[1] / "dist"
# Production compression and CDN timing differ from the local static server.
MINIMUM = {"performance": 90, "accessibility": 100, "best-practices": 95,
           "seo": 100, "agentic-browsing": 95}


class StaticSite(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def audit(url, report):
    subprocess.run([
        "lighthouse", url, "--quiet", "--output=json", f"--output-path={report}",
        "--chrome-flags=--headless=new --disable-dev-shm-usage",
        "--only-categories=" + ",".join(MINIMUM),
    ], check=True, timeout=120)
    data = json.loads(report.read_bytes())
    if data.get("runtimeError"):
        raise ValueError(f"{url} {data['runtimeError']}")
    scores = {key: round(100 * data["categories"][key]["score"]) for key in MINIMUM}
    audits = data["audits"]
    failures = [key for key, threshold in MINIMUM.items() if scores[key] < threshold]
    # An absent discovery file can be marked not applicable and leave a perfect score.
    for key in ("llms-txt", "ard-schema"):
        if audits[key]["score"] != 1:
            failures.append(key)
    if failures:
        for name in failures:
            refs = data["categories"].get(name, {}).get("auditRefs", [{"id": name}])
            for ref in refs:
                item = audits[ref["id"]]
                if item["score"] is not None and item["score"] < 1:
                    print(f"{url} {name} {item['title']} {item.get('displayValue', '')}", flush=True)
    return scores, failures


def main():
    release = json.loads((DIST / "agents.json").read_bytes())["latest_version"]
    pages = ["/", "/agents/", "/guide/", f"/schemas/{release}/entity/", "/example/acme/entity/company/"]
    handler = partial(StaticSite, directory=str(DIST))
    rows = ["| Page | " + " | ".join(MINIMUM) + " |", "| --- " * (1 + len(MINIMUM)) + "|"]
    failed = []
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, TemporaryDirectory() as tmp:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            for path in pages:
                scores, issues = audit(f"http://127.0.0.1:{server.server_port}{path}", Path(tmp) / "report.json")
                row = f"| {path} | " + " | ".join(map(str, scores.values())) + " |"
                print(row, flush=True)
                rows.append(row)
                if issues:
                    failed.append((path, issues))
        finally:
            server.shutdown()
    if summary := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(summary, "a", encoding="utf-8") as output:
            print("### Lighthouse mobile lab results\n", *rows, sep="\n", file=output)
    if failed:
        raise SystemExit(f"Lighthouse checks failed {failed}")


if __name__ == "__main__":
    main()
