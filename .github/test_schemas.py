"""Offline release and deployment checks. All writes stay in temporary sites."""
import hashlib
import io
import json
import shutil
import subprocess
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import schemas

TAG = "v1.2.3"
FILES = {
    "context.jsonld": b'{"@context":{"@version":1.1}}',
    "entity.schema.json": b'{"$id":"https://corpospec.com/schemas/v1.2.3/entity.schema.json"}',
}


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.base = self.root / "public/schemas"
        self.base.mkdir(parents=True)
        self.target = self.base / TAG
        self.archive = self.root / f"corpospec-schemas-{TAG}.tar.gz"
        self.checksum = Path(str(self.archive) + ".sha256")

    def bundle(self, files=FILES, *, extra=None, manifest=None):
        if manifest is None:
            manifest = "".join(f"{hashlib.sha256(data).hexdigest()}  {name}\n"
                               for name, data in sorted(files.items())).encode()
        with tarfile.open(self.archive, "w:gz") as archive:
            for name, data in {"SHA256SUMS": manifest, **files}.items():
                member = tarfile.TarInfo(f"{TAG}/{name}")
                member.size = len(data)
                archive.addfile(member, io.BytesIO(data))
            if extra:
                archive.addfile(extra)
        digest = hashlib.sha256(self.archive.read_bytes()).hexdigest()
        self.checksum.write_text(f"{digest}  {self.archive.name}\n")

    @patch("schemas.subprocess.run")
    @patch("schemas.subprocess.check_output")
    @patch("schemas.upstream", return_value=("commit", "tree"))
    def test_download_selects_only_the_successful_tag_run(self, upstream, output, run):
        output.return_value = b'[{"headBranch":"main","databaseId":1}]'
        with self.assertRaises(ValueError):
            schemas.download(TAG, self.root)
        run.assert_not_called()
        output.return_value = b'[{"headBranch":"v1.2.3","databaseId":2}]'
        self.assertEqual(schemas.download(TAG, self.root), self.archive)
        upstream.assert_called_with(TAG)
        self.assertIn("commit", output.call_args.args[0])
        self.assertIn("success", output.call_args.args[0])
        self.assertIn("check.yml", output.call_args.args[0])
        self.assertIn("schemas-v1.2.3", run.call_args.args[0])
        self.assertIn("2", run.call_args.args[0])

    @patch("schemas.subprocess.check_output")
    def test_latest_uses_only_stable_versions_in_numeric_order(self, output):
        self.target.mkdir()
        output.return_value = "abc refs/tags/v2.0.0-rc1\n"
        with self.assertRaisesRegex(ValueError, "Missing upstream tag"):
            schemas.latest(self.root)
        output.return_value = "abc refs/tags/v1.2.2\n"
        with self.assertRaisesRegex(ValueError, "Missing upstream tag"):
            schemas.latest(self.root)
        output.return_value = "abc refs/tags/v1.2.3\ndef refs/tags/v2.0.0-rc1\n"
        schemas.latest(self.root)
        output.return_value += "abc refs/tags/v1.9.0\ndef refs/tags/v1.10.0\n"
        with self.assertRaisesRegex(ValueError, "pnpm schemas:stage v1.10.0"):
            schemas.latest(self.root)

    def simulation_fixture(self, source):
        hashes = {}
        for name in schemas.SIMULATION_INPUTS:
            path = source / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(name.encode())
            hashes[name] = hashlib.sha256(path.read_bytes()).hexdigest()
        snapshot = self.root / "src/lib/simulation-data.json"
        snapshot.parent.mkdir(parents=True, exist_ok=True)
        snapshot.write_text(json.dumps({"sources": hashes, "revision": "a" * 40}))
        return snapshot

    def test_simulations_reject_changed_missing_or_unlisted_inputs(self):
        source = self.root / "upstream"
        snapshot = self.simulation_fixture(source)
        schemas.check_simulation_inputs(self.root, source)
        for name in schemas.SIMULATION_INPUTS:
            path = source / name
            original = path.read_bytes()
            path.write_bytes(b"changed")
            with self.assertRaisesRegex(ValueError, f"{name}.*simulations.mjs"):
                schemas.check_simulation_inputs(self.root, source)
            path.write_bytes(original)
        name = "examples/flows/close/financing.json"
        (source / name).unlink()
        with self.assertRaisesRegex(ValueError, "financing.json"):
            schemas.check_simulation_inputs(self.root, source)
        hashes = json.loads(snapshot.read_bytes())["sources"]
        for invalid in [None, {**hashes, "../extra": "x"}, {k: v for k, v in hashes.items() if k != name}]:
            snapshot.write_text(json.dumps({"sources": invalid}))
            with self.assertRaisesRegex(ValueError, "Expected exactly"):
                schemas.check_simulation_inputs(self.root, source)

    def test_simulations_reject_symlinked_files_and_directories(self):
        source = self.root / "upstream"
        snapshot = self.simulation_fixture(source)
        for path in (source / "examples/flows/close/expansion.json",
                     source / "examples/acme/financials", snapshot, source):
            target = path.rename(path.with_suffix(".original"))
            path.symlink_to(target)
            with self.assertRaisesRegex(ValueError, "symlink"):
                schemas.check_simulation_inputs(self.root, source)
            path.unlink()
            target.rename(path)

    def example_checkout(self, command, **kwargs):
        if command[:2] == ["git", "clone"]:
            source = Path(command[-1])
            (source / "Cargo.toml").write_text(f'[workspace.package]\nversion = "{self.main_version}"\n')
            shutil.copytree(self.target, source / "schemas")
            self.simulation_fixture(source)
            if self.changed_schema:
                (source / "schemas/entity.schema.json").write_text("{}")

    @patch("schemas.latest", return_value=TAG)
    @patch("schemas.subprocess.check_output", side_effect=lambda cmd, **_: (
        '[workspace.package]\nversion = "1.2.3"\n' if cmd[1] == "show" else "a" * 40))
    def test_examples_follow_same_version_corrections_and_fall_back_to_the_release(self, output, latest):
        self.target.mkdir()
        for name, data in FILES.items():
            (self.target / name).write_bytes(data)
        self.changed_schema = False
        for self.main_version in ("1.2.3", "1.3.0"):
            with self.subTest(version=self.main_version), patch("schemas.subprocess.run",
                     side_effect=self.example_checkout) as run:
                schemas.check_examples(self.root)
                commands = [call.args[0] for call in run.call_args_list]
                fetches = [cmd[-1] for cmd in commands if cmd[:2] == ["git", "fetch"]]
                self.assertEqual(fetches, ["refs/tags/v1.2.3"])
                self.assertEqual(any(cmd[1] == "checkout" for cmd in commands), self.main_version != "1.2.3")
                self.assertEqual(commands[-1][:-1], ["node", "--experimental-strip-types", ".github/examples.mjs"])
                self.assertEqual(run.call_args.kwargs["cwd"], self.root)
                self.assertTrue(all(call.kwargs["check"] for call in run.call_args_list))

        self.main_version, self.changed_schema = "1.2.3", True
        with patch("schemas.subprocess.run", side_effect=self.example_checkout) as run:
            with self.assertRaisesRegex(ValueError, "differs from the upstream schemas"):
                schemas.check_examples(self.root)
            self.assertFalse(any(call.args[0][0] == "node" for call in run.call_args_list))

    def test_guide_revision_must_belong_to_the_published_release(self):
        # Use a local repository so real ancestry and tree checks run offline.
        def git(*args):
            return subprocess.check_output(["git", *args], cwd=self.root, text=True,
                                           stderr=subprocess.DEVNULL).strip()

        def commit(name, text):
            (self.root / name).write_text(text)
            git("add", name)
            git("-c", "user.name=Website tests", "-c", "user.email=tests@example.com",
                "commit", "--no-gpg-sign", "-qm", "fixture")
            return git("rev-parse", "HEAD")

        git("init", "--quiet", "--initial-branch=main")
        previous = commit("Cargo.toml", '[workspace.package]\nversion = "1.2.2"')
        release = commit("Cargo.toml", '[workspace.package]\nversion = "1.2.3"')
        fix = commit("notes", "Reviewed correction")
        (self.root / "examples/flows/measures").mkdir(parents=True)
        plan = commit("examples/flows/measures/relay.json", "{}")
        (self.root / "examples/relay/market").mkdir(parents=True)
        record = commit("examples/relay/market/offer.yaml", "amount: 100")
        changed = commit("schema-paths.json", "{}")
        newer = commit("Cargo.toml", '[workspace.package]\nversion = "1.3.0"')
        unrelated = commit("notes", "Not on main")
        git("update-ref", "refs/remotes/origin/main", newer)
        def check(pin, compared=fix):
            schemas.check_revision(self.root, TAG, release, pin, compared)

        check(release)
        check(fix)
        for pin in (previous, unrelated, "0" * 40, "not-a-commit", None):
            with self.subTest(pin=pin), self.assertRaises(ValueError):
                check(pin)
        with self.assertRaisesRegex(ValueError, "does not declare"):
            check(newer)
        for older, current in ((fix, plan), (plan, record), (record, changed)):
            with self.assertRaisesRegex(ValueError, "different schemas"):
                check(older, current)

    def test_exact_files_and_no_overwrite(self):
        self.bundle()
        schemas.stage(self.root, TAG, self.archive)
        with self.assertRaises(FileExistsError):
            schemas.stage(self.root, TAG, self.archive)
        self.assertEqual({p.name: p.read_bytes() for p in self.target.iterdir()}, FILES)

    def test_reject_incomplete_or_corrupt_archive_before_writing(self):
        for files in [{}, {"context.jsonld": FILES["context.jsonld"]},
                      {"entity.schema.json": FILES["entity.schema.json"]},
                      {**FILES, "entity.schema.json": b'{"$id":"wrong"}'},
                      {**FILES, "context.jsonld": b"invalid"},
                      {**FILES, "unrelated.txt": b"{}"}]:
            self.bundle(files)
            with self.assertRaises(ValueError):
                schemas.stage(self.root, TAG, self.archive)
        self.bundle(manifest=b"")
        with self.assertRaises(ValueError):
            schemas.stage(self.root, TAG, self.archive)
        self.bundle()
        self.archive.write_bytes(self.archive.read_bytes() + b"changed")
        with self.assertRaises(ValueError):
            schemas.stage(self.root, TAG, self.archive)
        self.assertFalse(self.target.exists())

    def test_reject_unsafe_members(self):
        link = tarfile.TarInfo(f"{TAG}/link.schema.json")
        link.type = tarfile.SYMTYPE
        link.linkname = "entity.schema.json"
        for member in [link, tarfile.TarInfo(f"{TAG}/../other.schema.json"),
                       tarfile.TarInfo(f"{TAG}/entity.schema.json"),
                       tarfile.TarInfo("v9.9.9/context.jsonld")]:
            self.bundle(extra=member)
            with self.assertRaises(ValueError):
                schemas.stage(self.root, TAG, self.archive)
        self.assertFalse(self.target.exists())

    def test_reject_unsafe_targets_before_download(self):
        for tag in ["v0.1.0-rc1", "../v1.2.3", "v01.0.0", "latest"]:
            with self.assertRaises(ValueError):
                schemas.stage(self.root, tag)
        self.base.rmdir()
        self.base.symlink_to(self.root)
        with self.assertRaises(ValueError):
            schemas.stage(self.root, TAG)

    @patch("schemas.subprocess.check_output", return_value=b"public/schema-paths/v1.2.3.json\n")
    def test_existing_path_registry_is_immutable(self, _diff):
        with self.assertRaisesRegex(ValueError, "Published path rules"):
            schemas.check_history(self.root, "base")

    @patch("schemas.subprocess.check_output", return_value=b"")
    @patch("schemas.upstream")
    @patch("schemas.trees")
    def test_immutable_releases_and_exact_new_tree(self, trees, upstream, _diff):
        upstream.return_value = ("commit", "release")
        for changed in [{}, {TAG: "modified"}, {TAG: "original", "v2.0.0": "partial"}]:
            trees.side_effect = [{TAG: "original"}, changed]
            with self.assertRaises(ValueError):
                schemas.check_history(self.root, "base")
        trees.side_effect = [{TAG: "original"}, {TAG: "original", "v2.0.0": "release"}]
        schemas.check_history(self.root, "base")
        upstream.assert_called_with("v2.0.0")

    def test_local_links_and_assets(self):
        dist = self.root / "dist"
        explorer = dist / "schemas" / TAG / "explore"
        explorer.mkdir(parents=True)
        (explorer / "index.html").write_text('<a href="#entity=entity">Open</a>')
        (explorer.parent / "entity.schema.json").write_bytes(FILES["entity.schema.json"])
        (dist / "logo.svg").write_text("<svg/>")
        (dist / "index.html").write_text('<section id="a&b">Root</section>')
        source = dist / "guide page.html"
        source.write_text(f"""
          <img src="./logo.svg?cache=1"><a href="/#a%26b">Root</a>
          <a href="https://corpospec.com/guide%20page.html#same">Local</a>
          <a id="same" href="https://example.com/unknown">External</a>
          <a href="schemas/{TAG}/explore/?pillar=entity#entity=entity">Entity</a>
          <script>const text = '<a href="/not-real">';</script>""")
        schemas.check_links(dist)
        for link in ['<a href="#missing">', '<img src="logo%202.svg">',
                     '<link href="/missing.css">', '<script src="/missing.js"></script>',
                     '<a href="https://corpospec.com/#other">',
                     f'<a href="/schemas/{TAG}/explore/#entity=unknown">']:
            source.write_text(link)
            with self.assertRaisesRegex(ValueError, "guide page.html"):
                schemas.check_links(dist)

    def test_deployment_requires_unchanged_files_and_generated_pages(self):
        schema = json.loads(FILES["entity.schema.json"])
        schema.update({"properties": {"name": {}}, "$defs": {"Address": {}}})
        self.bundle({**FILES, "entity.schema.json": json.dumps(schema).encode()})
        schemas.stage(self.root, TAG, self.archive)
        (self.root / "public/CNAME").write_text("corpospec.com")
        dist = self.root / "dist"
        shutil.copytree(self.root / "public", dist)
        for path in [*schemas.PAGES, f"schemas/{TAG}/index.html",
                     f"schemas/{TAG}/explore/index.html", f"schemas/{TAG}/entity/index.html"]:
            page = dist / path
            page.parent.mkdir(parents=True, exist_ok=True)
            page.write_text("test")
        release = dist / "schemas" / TAG
        detail = release / "entity/index.html"
        html = '<div id="field-name"></div><details id="def-Address"></details>'
        detail.write_text(html)
        with self.assertRaises(ValueError):
            schemas.verify(self.root)
        (release / "search.json").write_text(json.dumps([{"slug": "wrong"}]))
        with self.assertRaises(ValueError):
            schemas.verify(self.root)
        (release / "search.json").write_text(json.dumps([{"slug": "entity"}]))
        schemas.verify(self.root)
        for anchor in ("def-Address", "field-name"):
            detail.write_text(html.replace(anchor, "removed"))
            with self.assertRaisesRegex(ValueError, "Missing anchors.*" + anchor):
                schemas.verify(self.root)
        detail.write_text(html)
        (release / "context.jsonld").write_bytes(b"{}")
        with self.assertRaises(ValueError):
            schemas.verify(self.root)


if __name__ == "__main__":
    unittest.main()
