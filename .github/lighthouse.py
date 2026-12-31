"""Audit the built pages on loopback. Keep reports and the browser profile local."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
from statistics import median
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread

DIST = Path(__file__).resolve().parents[1] / "dist"
MINIMUM = {"performance": 90, "accessibility": 100, "best-practices": 95,
           "seo": 100, "agentic-browsing": 95}


class StaticSite(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".woff2": "font/woff2"}

    def do_GET(self):
        if self.path.endswith(".woff2"):
            self.server.font_requests.append(self.path)
        super().do_GET()

    def end_headers(self):
        # Match the public host so the browser can reuse fresh font responses.
        self.send_header("Cache-Control", "max-age=600")
        super().end_headers()

    def log_message(self, *_):
        pass


def audit(url, report, device):
    subprocess.run([
        "lighthouse", url, "--quiet", "--output=json", f"--output-path={report}",
        *(["--preset=desktop"] if device == "desktop" else []),
        "--chrome-flags=--headless=new --disable-dev-shm-usage",
        "--only-categories=" + ",".join(MINIMUM),
    ], check=True, timeout=120)
    data = json.loads(report.read_bytes())
    if data.get("runtimeError"):
        raise ValueError(f"{url} {data['runtimeError']}")
    if data["configSettings"]["formFactor"] != device:
        raise ValueError(f"Incorrect Lighthouse preset for {device}")
    scores = {key: round(100 * data["categories"][key]["score"]) for key in MINIMUM}
    audits = data["audits"]
    failures = [key for key, threshold in MINIMUM.items() if scores[key] < threshold]
    # An absent discovery file can be marked not applicable and leave a perfect score.
    for key in ("llms-txt", "ard-schema"):
        if audits[key]["score"] != 1:
            failures.append(key)
    if failures:
        for task in audits["long-tasks"].get("details", {}).get("items", [])[:5]:
            print(f"{url} long task {task.get('duration')} ms {task.get('url')}", flush=True)
        for name in failures:
            refs = data["categories"].get(name, {}).get("auditRefs", [{"id": name}])
            for ref in refs:
                item = audits[ref["id"]]
                if item["score"] is not None and item["score"] < 1:
                    print(f"{url} {name} {item['title']} {item.get('displayValue', '')}", flush=True)
    blocking = round(audits["total-blocking-time"]["numericValue"])
    lcp = round(audits["largest-contentful-paint"]["numericValue"])
    return scores, failures, blocking, lcp


def check_samples(samples):
    # Only performance is timing-dependent. One failed accessibility, SEO,
    # browser practice or discovery check must fail the whole set.
    issues = {name for _, failures, _, _ in samples for name in failures if name != "performance"}
    performance = median(scores["performance"] for scores, *_ in samples)
    if performance < MINIMUM["performance"]:
        issues.add("performance")
    return performance, sorted(issues)


def main():
    release = json.loads((DIST / "agents.json").read_bytes())["latest_version"]
    pages = ["/", "/why/", "/agents/", "/guide/", "/guide/lifecycle/", "/guide/close/",
             "/guide/pillars/", "/guide/group-reporting/", "/simulations/", "/simulations/financing/",
             "/simulations/expansion/", "/simulations/consolidation/", f"/schemas/{release}/entity/",
             f"/schemas/{release}/explore/", "/example/", "/example/acme/entity/company/"]
    handler = partial(StaticSite, directory=str(DIST))
    columns = ["Device", "Page", *MINIMUM, "TBT (ms)", "LCP (ms)"]
    rows = ["| " + " | ".join(columns) + " |", "| --- " * len(columns) + "|"]
    failed = []
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, TemporaryDirectory() as tmp:
        server.font_requests = []
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            origin = f"http://127.0.0.1:{server.server_port}"
            # Test repeat visits separately before timing cold page loads.
            subprocess.run(["node", str(Path(__file__).with_name("test_font_cache.mjs")), origin],
                           check=True, timeout=60)
            # A worker can hide an origin fetch from the page's timing API.
            # The server must see exactly one download of each font in total.
            if len(server.font_requests) != 2 or len(set(server.font_requests)) != 2:
                raise ValueError(f"Expected two distinct font downloads, got {server.font_requests}")
            print("Both fonts reused with zero transfer on the second visit.", flush=True)
            subprocess.run(["node", str(Path(__file__).with_name("test_simulations.mjs")), origin],
                           check=True, timeout=60)
            subprocess.run(["node", str(Path(__file__).with_name("test_search.mjs")), origin],
                           check=True, timeout=60)
            for device in ("mobile", "desktop"):
                for path in pages:
                    # Measure the mobile homepage three times on every run.
                    # Keep every sample in the summary, including outliers.
                    count = 3 if (device, path) == ("mobile", "/") else 1
                    samples = []
                    for i in range(count):
                        sample = audit(origin + path, Path(tmp) / "report.json", device)
                        samples.append(sample)
                        scores, _, tbt, lcp = sample
                        label = device if count == 1 else f"{device} {i + 1}/{count}"
                        values = [label, path, *scores.values(), tbt, lcp]
                        row = "| " + " | ".join(map(str, values)) + " |"
                        print(row, flush=True)
                        rows.append(row)
                    performance, issues = check_samples(samples)
                    if count > 1:
                        print(f"{device} {path} median performance {performance}", flush=True)
                        rows.insert(0, f"Mobile homepage median performance **{performance}**\n")
                    if issues:
                        failed.append((device, path, issues))
        finally:
            server.shutdown()
    if summary := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(summary, "a", encoding="utf-8") as output:
            print("### Lighthouse lab results\n", *rows, sep="\n", file=output)
    if failed:
        raise SystemExit(f"Lighthouse checks failed {failed}")


if __name__ == "__main__":
    main()
