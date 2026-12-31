"""Stage published CorpoSpec bundles and verify the static site."""
import argparse
import gzip
import hashlib
import io
import json
import re
import subprocess
import tarfile
import tempfile
import tomllib
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

REPO = "github.com/CorpoSpec/corpospec"
TAG = re.compile(r"v(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}")
SCHEMA = re.compile(r"[a-z0-9][a-z0-9-]*\.schema\.json")
PAGES = ("index.html", "spec/index.html", "guide/index.html", "guide/reviews/index.html", "example/index.html",
         "schemas/index.html", "sitemap-index.xml")
LIMIT = 32 * 1024 * 1024
SIMULATION_INPUTS = (
    "examples/flows/close/financing.json",
    "examples/flows/close/expansion.json",
    "examples/flows/close/consolidation.json",
    "examples/acme/financials/actuals/2026-03.yaml",
    "examples/flows/subscription.json",
)


def validate(tag, files):
    if not TAG.fullmatch(tag) or "context.jsonld" not in files or len(files) < 2:
        raise ValueError(f"Expected a stable version, schemas and context.jsonld for {tag}")
    for name, data in files.items():
        doc = json.loads(data)
        if name == "context.jsonld":
            if not isinstance(doc, dict) or "@context" not in doc:
                raise ValueError("Invalid JSON-LD context")
        elif not (SCHEMA.fullmatch(name) and isinstance(doc, dict)
                  and doc.get("$id") == f"https://corpospec.com/schemas/{tag}/{name}"):
            raise ValueError(f"Unexpected schema name or ID in {tag}/{name}")


def unpack(tag, path):
    if path.name != f"corpospec-schemas-{tag}.tar.gz" or path.stat().st_size > LIMIT:
        raise ValueError("Unexpected archive name or size")
    data = path.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    if Path(str(path) + ".sha256").read_bytes() != f"{digest}  {path.name}\n".encode():
        raise ValueError("Archive checksum mismatch")
    with gzip.GzipFile(fileobj=io.BytesIO(data)) as compressed:
        raw = compressed.read(LIMIT + 1)
    if len(raw) > LIMIT:
        raise ValueError("Uncompressed archive exceeds 32 MiB")
    files = {}
    # Read regular members into memory. Archive paths never become output paths.
    with tarfile.open(fileobj=io.BytesIO(raw), mode="r:") as archive:
        for member in archive:
            version, _, name = member.name.partition("/")
            if (version != tag or name in files or not member.isfile() or member.issparse()
                    or not (SCHEMA.fullmatch(name) or name in ("SHA256SUMS", "context.jsonld"))):
                raise ValueError(f"Unexpected or duplicate archive member {member.name!r}")
            files[name] = archive.extractfile(member).read()
    manifest = files.pop("SHA256SUMS", None)
    expected = "".join(f"{hashlib.sha256(data).hexdigest()}  {name}\n"
                       for name, data in sorted(files.items()))
    if manifest != expected.encode():
        raise ValueError("SHA256SUMS does not match the complete schema set")
    validate(tag, files)
    return files, digest


def latest(root):
    """Report newer stable tags independently of the site build."""
    def version(tag):
        return tuple(map(int, tag[1:].split(".")))

    rows = subprocess.check_output(["git", "ls-remote", "--tags", "--refs",
                                    f"https://{REPO}.git", "refs/tags/v*"], text=True)
    tags = (row.split("refs/tags/")[-1] for row in rows.splitlines())
    newest = max(filter(TAG.fullmatch, tags), key=version, default=None)
    published = max((p.name for p in (root / "public/schemas").iterdir()
                     if p.is_dir() and TAG.fullmatch(p.name)), key=version)
    if not newest or version(newest) < version(published):
        raise ValueError(f"Missing upstream tag {published} in {REPO}")
    if version(newest) > version(published):
        raise ValueError(f"{newest} is newer than {published}. After tag checks pass, "
                         f"run pnpm schemas:stage {newest}")
    print(f"Latest stable tag {newest}. Latest published version {published}.")
    return published


def check_simulation_inputs(root, source):
    """Check the inputs without running the upstream CLI or opening paths from JSON."""
    def regular_file(base, name):
        if base.is_symlink():
            raise ValueError("Unexpected symlink at checkout root")
        path = base
        for component in Path(name).parts:
            path /= component
            if path.is_symlink():
                raise ValueError(f"Unexpected symlink in {name}")
        if not path.is_file():
            raise ValueError(f"Expected regular file {name}")
        return path

    snapshot = json.loads(regular_file(root, "src/lib/simulation-data.json").read_bytes())
    hashes = snapshot.get("sources") if isinstance(snapshot, dict) else None
    if not isinstance(hashes, dict) or hashes.keys() != set(SIMULATION_INPUTS):
        raise ValueError("Expected exactly the reviewed source paths in simulation-data.json")
    for name in SIMULATION_INPUTS:
        with regular_file(source, name).open("rb") as file:
            digest = hashlib.file_digest(file, "sha256").hexdigest()
        if hashes[name] != digest:
            raise ValueError(f"Simulation input changed: {name}. Review the public checkout, "
                             "then run node .github/simulations.mjs ../corpospec --write")
    print(f"Verified {len(SIMULATION_INPUTS)} simulation inputs")
    return snapshot.get("revision")


def check_revision(source, tag, release, revision, compared):
    """Keep the CLI used by the guides on the same release as their data."""
    if not isinstance(revision, str) or not re.fullmatch("[0-9a-f]{40}", revision):
        raise ValueError("Expected a full commit ID in simulation-data.json")
    if revision != release:
        # A reviewed correction between releases is valid only on the public
        # main history for this version. Never fetch a revision named by a PR.
        for earlier, later in ((release, revision), (revision, "origin/main")):
            result = subprocess.run(["git", "merge-base", "--is-ancestor", earlier, later],
                                    cwd=source, stderr=subprocess.PIPE)
            if result.returncode:
                raise ValueError(f"Guide revision {revision} is outside the public history for {tag}")
    cargo = subprocess.check_output(["git", "show", revision + ":Cargo.toml"], cwd=source, text=True)
    if "v" + tomllib.loads(cargo)["workspace"]["package"]["version"] != tag:
        raise ValueError(f"Guide revision {revision} does not declare {tag}")
    if revision != compared:
        # A newer checkout can have unchanged schemas and simulations but a
        # different observation, measure plan or confirmation policy.
        diff = subprocess.run(["git", "diff", "--quiet", "--no-ext-diff", revision, compared,
                               "--", "schemas", "schema-paths.json", *SIMULATION_INPUTS,
                               "examples/*.yaml", "examples/*.md", "examples/flows/*.json"], cwd=source)
        if diff.returncode:
            raise ValueError(f"Guide revision {revision} uses different schemas, paths, examples or report inputs")
    print(f"Verified guide and simulation revision {revision} against {tag}")


def check_examples(root):
    """Compare with reviewed upstream records without running code from that checkout."""
    tag = latest(root)
    with tempfile.TemporaryDirectory() as tmp:
        source = Path(tmp)
        # Example corrections can land between releases without a version bump.
        subprocess.run(["git", "clone", "--quiet", "--single-branch", "--no-tags", "--branch=main",
                        f"https://{REPO}.git", tmp], check=True)
        # Resolve annotated and lightweight tags even when main reports the same version.
        subprocess.run(["git", "fetch", "--quiet", "--no-tags", "origin", f"refs/tags/{tag}"],
                       cwd=source, check=True)
        release = subprocess.check_output(["git", "rev-parse", "FETCH_HEAD^{commit}"],
                                          cwd=source, text=True).strip()
        version = tomllib.loads((source / "Cargo.toml").read_text())["workspace"]["package"]["version"]
        if f"v{version}" != tag:
            # main may already be preparing the next release. Require the exact
            # published tag in that case. Never compare with an arbitrary branch.
            subprocess.run(["git", "checkout", "--quiet", "--detach", release],
                           cwd=source, check=True)
        commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=source, text=True).strip()
        print(f"Checking {tag} against {REPO} at {commit}", flush=True)
        expected = source / "schemas"
        published = root / "public/schemas" / tag
        if {p.name: p.read_bytes() for p in expected.iterdir()} != {
                p.name: p.read_bytes() for p in published.iterdir()}:
            raise ValueError(f"{tag} differs from the upstream schemas at {commit}")
        revision = check_simulation_inputs(root, source)
        check_revision(source, tag, release, revision, commit)
        subprocess.run(["node", "--experimental-strip-types", ".github/examples.mjs", tmp],
                       cwd=root, check=True)


def upstream(tag):
    """Resolve the exact tag and its schema tree without checking out upstream code."""
    if not TAG.fullmatch(tag):
        raise ValueError("Expected a stable vX.Y.Z tag")
    with tempfile.TemporaryDirectory() as repo:
        subprocess.run(["git", "init", "--bare", "-q"], cwd=repo, check=True)
        subprocess.run(["git", "fetch", "-q", "--depth=1", "--no-tags", "--filter=blob:none",
                        f"https://{REPO}.git", f"refs/tags/{tag}"], cwd=repo, check=True)
        return subprocess.check_output(["git", "rev-parse", "FETCH_HEAD^{commit}",
                                        "FETCH_HEAD:schemas"], cwd=repo, text=True).splitlines()


def download(tag, output):
    commit, _ = upstream(tag)
    runs = json.loads(subprocess.check_output([
        "gh", "run", "list", "--repo", REPO, "--workflow", "check.yml", "--event", "push",
        "--status", "success", "--commit", commit, "--json", "databaseId,headBranch",
    ]))
    run = next((r["databaseId"] for r in runs if r["headBranch"] == tag), None)
    if run is None:
        raise ValueError(f"No successful tag run for {tag} at {commit}")
    subprocess.run(["gh", "run", "download", str(run), "--repo", REPO, "--name",
                    f"schemas-{tag}", "--dir", str(output)], check=True)
    print(f"Source {commit} from https://{REPO}/actions/runs/{run}")
    return output / f"corpospec-schemas-{tag}.tar.gz"


def stage(root, tag, archive=None):
    base = root / "public/schemas"
    if not TAG.fullmatch(tag) or base.parent.is_symlink() or base.is_symlink() or not base.is_dir():
        raise ValueError("Expected a stable vX.Y.Z tag and a site checkout containing public/schemas")
    target = base / tag
    if target.exists() or target.is_symlink():
        raise FileExistsError(f"{tag} already exists. Published versions are immutable.")
    with tempfile.TemporaryDirectory(dir=root) as temp:
        files, digest = unpack(tag, archive or download(tag, Path(temp)))
        ready = Path(temp) / tag
        ready.mkdir()
        for name, data in files.items():
            (ready / name).write_bytes(data)
        ready.rename(target)
    print(f"Staged {len(files) - 1} schemas for {tag}. Archive SHA-256 {digest}")


def trees(root, ref):
    rows = subprocess.check_output(["git", "ls-tree", f"{ref}:public/schemas"], cwd=root, text=True)
    return {name: oid for _, _, oid, name in (row.split() for row in rows.splitlines())}


def check_history(root, base):
    # Snapshot files sit outside the upstream schema trees. The rolling
    # schema-paths.json alias may advance, but a released snapshot may not.
    changed = subprocess.check_output(["git", "diff", "--no-renames", "--diff-filter=DMT",
                                       "--name-only", base, "HEAD", "--", "public/schema-paths"], cwd=root)
    if changed:
        raise ValueError("Published path rules changed or disappeared: " + changed.decode().strip())
    # Tree IDs include every path, mode and byte, including additions to existing versions.
    previous = trees(root, base)
    current = trees(root, "HEAD")
    for tag, oid in previous.items():
        if current.get(tag) != oid:
            raise ValueError(f"Published version {tag} changed or disappeared")
    for tag in current.keys() - previous.keys():
        commit, oid = upstream(tag)
        if current[tag] != oid:
            raise ValueError(f"{tag} differs from the upstream schemas at {commit}")


class PageLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.urls = set()

    def handle_starttag(self, tag, attrs):
        for name, value in attrs:
            if not value:
                continue
            if name == "id" or (tag == "a" and name == "name"):
                self.ids.add(value)
            elif name in ("href", "src", "poster", "xlink:href"):
                self.urls.add(value)
            elif name == "srcset" and "data:" not in value:
                self.urls.update(item.split()[0] for item in value.split(",") if item.strip())
        if tag == "meta" and ("property", "og:image") in attrs:
            self.urls.add(dict(attrs)["content"])


def check_links(dist):
    # Parse each page once. Keep one example source per URL for diagnostics.
    files, anchors, links = set(), {}, {}
    for path in dist.rglob("*"):
        if path.is_symlink() or (any(part.startswith(".") for part in path.relative_to(dist).parts)
                                 and path.relative_to(dist).as_posix() not in {
                                     ".well-known", ".well-known/ai-catalog.json"}):
            raise ValueError(f"Unexpected deployment file {path.relative_to(dist)}")
        if not path.is_file():
            continue
        source = "/" + path.relative_to(dist).as_posix()
        files.add(source)
        if path.suffix == ".html":
            page = PageLinks()
            page.feed(path.read_text(encoding="utf-8"))
            page.close()
            anchors[source] = page.ids
            for url in page.urls:
                links.setdefault(url if url.startswith("/") else urljoin(source, url), source)

    broken = []
    for url, source in links.items():
        parsed = urlsplit(url)
        if parsed.scheme not in ("", "http", "https") or parsed.hostname not in (None, "corpospec.com"):
            continue
        target = unquote(parsed.path or "/")
        if target not in files:
            target = target.rstrip("/") + "/index.html"
        fragment = unquote(parsed.fragment)
        if target not in files:
            broken.append(f"{source} -> {url}")
        elif fragment and target in anchors and fragment not in anchors[target]:
            if target.endswith("/explore/index.html") and fragment.startswith("entity="):
                slug = fragment.removeprefix("entity=")
                if target.removesuffix("explore/index.html") + slug + ".schema.json" in files:
                    continue
            broken.append(f"{source} -> {url}")
    if broken:
        raise ValueError(f"{len(broken)} broken local links\n" + "\n".join(sorted(broken)[:12]))
    return anchors


def verify(root):
    public = root / "public"
    dist = root / "dist"

    def require(path):
        if not path.is_file() or not path.stat().st_size:
            raise ValueError(f"Missing or empty {path.relative_to(root)}")

    anchors = check_links(dist)
    for name in PAGES:
        require(dist / name)
    require(public / "CNAME")
    for source in public.rglob("*"):
        if source.is_symlink():
            raise ValueError(f"Unexpected public symlink {source.relative_to(root)}")
        if source.is_file():
            copied = dist / source.relative_to(public)
            require(copied)
            if source.read_bytes() != copied.read_bytes():
                raise ValueError(f"Changed deployment file {copied.relative_to(root)}")

    count = 0
    for release in (public / "schemas").iterdir():
        files = {p.name: p.read_bytes() for p in release.iterdir()}
        validate(release.name, files)
        pages = dist / "schemas" / release.name
        slugs = {name.removesuffix(".schema.json") for name in files if name != "context.jsonld"}
        for slug in ("", "explore", *slugs):
            require(pages / slug / "index.html")
        # A missing field and its self-link would disappear together. Check
        # published fragment IDs against each release, including the archives.
        for slug in slugs:
            schema = json.loads(files[slug + ".schema.json"])
            expected = {"field-" + name for name in schema.get("properties", {})}
            expected.update("def-" + name for name in schema.get("$defs", {}))
            page = f"/schemas/{release.name}/{slug}/index.html"
            missing = expected - anchors[page]
            if missing:
                raise ValueError(f"Missing anchors in {page}: {sorted(missing)}")
        require(pages / "search.json")
        entries = json.loads((pages / "search.json").read_bytes())
        if (not isinstance(entries, list) or len(entries) != len(slugs)
                or {str(e.get("slug")) for e in entries if isinstance(e, dict)} != slugs):
            raise ValueError(f"Incomplete search index for {release.name}")
        count += len(slugs)
    if not count:
        raise ValueError("Missing published schemas")
    print(f"Verified the site and {count} schema pages, search entries and raw files")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    stage_args = commands.add_parser("stage")
    stage_args.add_argument("tag")
    stage_args.add_argument("--archive", type=Path, help="Local .tar.gz with an adjacent .sha256")
    commands.add_parser("latest", help="Check for a newer stable upstream tag")
    commands.add_parser("examples", help="Check examples against the current public standard")
    commands.add_parser("verify").add_argument("--base", help="Compare committed versions with a base commit")
    args = parser.parse_args()
    site = Path(__file__).resolve().parents[1]
    try:
        if args.command == "stage":
            stage(site, args.tag, args.archive)
        elif args.command == "latest":
            latest(site)
        elif args.command == "examples":
            check_examples(site)
        else:
            if args.base:
                if subprocess.check_output(["git", "status", "--porcelain", "--ignored", "--",
                                            "public/schemas", "public/schema-paths"], cwd=site):
                    raise ValueError("Commit the schema set and path snapshots before comparing with a base commit")
                check_history(site, args.base)
            verify(site)
    except (ValueError, OSError, EOFError, tarfile.TarError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"{error}\n")
