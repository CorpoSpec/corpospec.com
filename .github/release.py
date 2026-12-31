"""Consume an immutable public release in the site repository."""
import argparse
import hashlib
import json
import os
import platform
import re
import subprocess
import tarfile
import tempfile
from pathlib import Path

from schemas import LIMIT, REPO, TAG, check_simulation_inputs, stage, unpack, upstream

SITE = Path(__file__).resolve().parents[1]
SOURCE_ONLY = {"v0.19.0", "v0.20.0"}


def github(*args):
    return json.loads(subprocess.check_output(["gh", "release", *args, "--repo", REPO]))


def version(tag):
    if not TAG.fullmatch(tag):
        raise ValueError("Expected a stable vX.Y.Z tag")
    return tuple(map(int, tag[1:].split(".")))


def current(root):
    return max((p.name for p in (root / "public/schemas").iterdir()
                if p.is_dir() and TAG.fullmatch(p.name)), key=version)


def next_version(root, requested=None):
    existing = current(root)
    if requested:
        if requested in SOURCE_ONLY or version(requested) <= version(existing):
            raise ValueError(f"{requested} must be a binary release newer than {existing}")
        return requested
    rows = github("list", "--exclude-drafts", "--exclude-pre-releases", "--limit", "100",
                  "--json", "tagName,isImmutable")
    stable = [row["tagName"] for row in rows
              if row.get("isImmutable") is True and TAG.fullmatch(row["tagName"])
              and row["tagName"] not in SOURCE_ONLY]
    newest = max([existing, *stable], key=version)
    return newest if newest != existing else None


def native_asset(tag):
    target = {
        ("Linux", "x86_64"): "x86_64-unknown-linux-musl",
        ("Linux", "aarch64"): "aarch64-unknown-linux-musl",
        ("Darwin", "arm64"): "aarch64-apple-darwin",
        ("Darwin", "x86_64"): "x86_64-apple-darwin",
    }.get((platform.system(), platform.machine()))
    if not target:
        raise ValueError("Use a supported Linux or macOS host to reproduce the reports")
    return f"corpospec-{tag}-{target}.tar.gz"


def download(tag, folder):
    """Require the official release, its attestation and every consumed asset digest."""
    version(tag)
    info = github("view", tag, "--json", "tagName,isImmutable,isDraft,isPrerelease")
    if info != {"tagName": tag, "isImmutable": True, "isDraft": False, "isPrerelease": False}:
        raise ValueError(f"Expected a published, stable, immutable release for {tag}")

    def gh(*args):
        subprocess.run(["gh", "release", *args, "--repo", REPO], check=True)

    gh("verify", tag)
    bundle = f"corpospec-schemas-{tag}.tar.gz"
    names = [native_asset(tag), "install.sh", "schema-paths.json",
             f"corpospec-examples-{tag}.tar.gz", bundle, bundle + ".sha256"]
    patterns = [arg for name in ["release.json", *names] for arg in ("--pattern", name)]
    gh("download", tag, "--dir", str(folder), *patterns)
    manifest = folder / "release.json"
    gh("verify-asset", tag, str(manifest))
    release = json.loads(manifest.read_bytes())
    commit, _ = upstream(tag)
    if (release.get("format_version") != 1 or release.get("version") != tag[1:] or
            release.get("commit") != commit or not re.fullmatch("[0-9a-f]{40}", commit) or
            not isinstance(release.get("assets"), dict)):
        raise ValueError(f"Invalid release metadata or commit for {tag}")
    # Release verification binds the bytes to the tag. Build provenance also
    # identifies the workflow and runner that produced the manifest.
    repository = REPO.removeprefix("github.com/")
    subprocess.run(["gh", "attestation", "verify", str(manifest), "--repo", repository,
                    "--deny-self-hosted-runners", "--source-digest", commit,
                    "--source-ref", f"refs/tags/{tag}",
                    "--signer-workflow", f"{repository}/.github/workflows/check.yml"], check=True)
    for name in names:
        path = folder / name
        gh("verify-asset", tag, str(path))
        with path.open("rb") as file:
            if hashlib.file_digest(file, "sha256").hexdigest() != release["assets"].get(name):
                raise ValueError(f"Digest mismatch for {name}")
    return commit


def unpack_examples(path, folder):
    total = 0
    with tarfile.open(path, "r:gz") as archive:
        for member in archive:
            parts = member.name.split("/")
            total += member.size
            if (not member.isfile() or member.issparse() or total > LIMIT or len(parts) < 2 or
                    parts[0] != "examples" or any(not part or part.startswith(".") or "\\" in part
                                                  for part in parts)):
                raise ValueError(f"Unexpected example {member.name!r}")
            target = folder.joinpath(*parts)
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open("xb") as file:
                file.write(archive.extractfile(member).read())


def compare_schemas(root, tag, released):
    published = root / "public/schemas" / tag
    if released != {p.name: p.read_bytes() for p in published.iterdir()}:
        raise ValueError(f"{tag} differs from the upstream schemas")


def check_legacy(root, tag, source):
    """The source releases predate downloadable binaries."""
    subprocess.run(["git", "init", "--quiet"], cwd=source, check=True)
    subprocess.run(["git", "fetch", "--quiet", "--depth=1", "--no-tags",
                    f"https://{REPO}.git", f"refs/tags/{tag}"], cwd=source, check=True)
    subprocess.run(["git", "checkout", "--quiet", "--detach", "FETCH_HEAD"],
                   cwd=source, check=True)
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=source, text=True).strip()
    if commit != check_simulation_inputs(root, source):
        raise ValueError(f"Site revision differs from {tag}")
    compare_schemas(root, tag, {p.name: p.read_bytes() for p in (source / "schemas").iterdir()})
    subprocess.run(["node", "--experimental-strip-types", ".github/examples.mjs", str(source)],
                   cwd=root, check=True)


def consume(root, tag, write=False, smoke=False):
    with tempfile.TemporaryDirectory() as tmp:
        source = Path(tmp)
        if not write and tag in SOURCE_ONLY and not (root / "public/release.json").exists():
            check_legacy(root, tag, source)
            return
        revision = download(tag, source)
        archive = source / f"corpospec-schemas-{tag}.tar.gz"
        manifest = (source / "release.json").read_bytes()
        pin = root / "public/release.json"
        if pin.is_symlink():
            raise ValueError("Unexpected symlink at release.json")
        unpack_examples(source / f"corpospec-examples-{tag}.tar.gz", source)
        if write:
            stage(root, tag, archive)
            pin.write_bytes(manifest)
        else:
            compare_schemas(root, tag, unpack(tag, archive)[0])
            if pin.read_bytes() != manifest:
                raise ValueError("The published release manifest differs from the verified release")
        # No credentials are needed to install public assets or run the CLI.
        env = {key: os.environ[key] for key in ("HOME", "PATH", "TMPDIR", "LANG") if key in os.environ}

        def run(*cmd):
            subprocess.run(cmd, check=True, cwd=root, env=env)

        flags = ["--write"] if write else []
        run("node", "--experimental-strip-types", ".github/examples.mjs", str(source), *flags)
        prefix = source / "installed"
        run("sh", str(source / "install.sh"), "--version", tag[1:], "--prefix", str(prefix),
            "--archive-dir", str(source))
        cli = prefix / "bin/corpospec"
        rules = subprocess.check_output([cli, "schema", "paths", "--format", "json"], env=env)
        if rules != (source / "schema-paths.json").read_bytes():
            raise ValueError("Installed CLI path rules differ from the release")
        for manifest_path in (root / "content/examples").glob("*/manifest.yaml"):
            run(str(prefix / "bin/corpospec-validate"), "validate", ".",
                "--corpospec-dir", str(manifest_path.parent.relative_to(root)))
        run("node", ".github/simulations.mjs", str(source), "--release", revision, *flags)
        if check_simulation_inputs(root, source) != revision:
            raise ValueError(f"Guide and calculation inputs must match {revision}")
        if smoke:
            run("pnpm", "build")
            run("python3", "-B", ".github/quickstart.py", "--validator",
                str(prefix / "bin/corpospec-validate"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["latest", "stage", "check"])
    parser.add_argument("tag", nargs="?")
    parser.add_argument("--smoke", action="store_true", help="Build and exercise the rendered quickstart")
    args = parser.parse_args()
    try:
        if args.command == "check":
            consume(SITE, current(SITE), smoke=args.smoke)
        else:
            tag = next_version(SITE, args.tag)
            if args.command == "latest":
                if tag:
                    print(tag)
            elif tag:
                consume(SITE, tag, write=True, smoke=args.smoke)
            else:
                print("No newer release.")
    except (ValueError, OSError, EOFError, tarfile.TarError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"{error}\n")
