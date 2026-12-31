"""Offline release consumption tests. No GitHub credentials or downloads."""
import hashlib
import io
import json
import subprocess
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import release

TAG = "v1.2.3"
COMMIT = "e" * 40


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        (self.root / "public/schemas/v1.1.0").mkdir(parents=True)

    @patch("release.github")
    def test_selects_stable_semver_and_never_downgrades(self, github):
        github.return_value = [{"tagName": tag, "isImmutable": True} for tag in
                               ["v0.20.0", "v1.1.0", "v1.2.0", "v1.10.0", "v2.0.0-beta", "other"]]
        github.return_value.extend([{"tagName": "v2.0.0", "isImmutable": False}, {"tagName": "v3.0.0"}])
        self.assertEqual(release.next_version(self.root), "v1.10.0")
        self.assertIn("isImmutable", github.call_args.args[-1])
        (self.root / "public/schemas/v1.10.0").mkdir()
        self.assertIsNone(release.next_version(self.root))
        for tag in ("v1.0.0", "v1.10.0", "v1.11.0-alpha", "../../bad"):
            with self.assertRaises(ValueError):
                release.next_version(self.root, tag)

    @patch("release.github", return_value=[{"tagName": "v0.20.0", "isImmutable": True}])
    def test_no_automatic_upgrade_to_a_source_only_tag(self, github):
        (self.root / "public/schemas/v1.1.0").rename(self.root / "public/schemas/v0.19.0")
        self.assertIsNone(release.next_version(self.root))
        with self.assertRaises(ValueError):
            release.next_version(self.root, "v0.20.0")

    @patch("release.check_legacy")
    def test_legacy_is_available_only_for_existing_source_releases(self, legacy):
        release.consume(self.root, "v0.19.0")
        legacy.assert_called_once()
        with patch("release.download", side_effect=ValueError("not verified")):
            with self.assertRaisesRegex(ValueError, "not verified"):
                release.consume(self.root, TAG)
        legacy.assert_called_once()

    @patch("release.subprocess.run")
    @patch("release.subprocess.check_output")
    @patch("release.check_simulation_inputs")
    def test_historical_site_requires_the_tag_and_complete_schema_set(self, inputs, output, run):
        source = self.root / "source"
        (source / "schemas").mkdir(parents=True)
        for folder in (source / "schemas", self.root / "public/schemas/v1.1.0"):
            (folder / "test.schema.json").write_bytes(b"{}")
        output.return_value = COMMIT
        inputs.return_value = "b" * 40
        with self.assertRaisesRegex(ValueError, "revision"):
            release.check_legacy(self.root, "v1.1.0", source)
        inputs.return_value = COMMIT
        release.check_legacy(self.root, "v1.1.0", source)
        self.assertIn("refs/tags/v1.1.0", [call.args[0][-1] for call in run.call_args_list])
        self.assertIn(".github/examples.mjs", run.call_args.args[0])
        (source / "schemas/other.schema.json").write_text("{}")
        with self.assertRaisesRegex(ValueError, "differs"):
            release.check_legacy(self.root, "v1.1.0", source)

    def test_examples_are_regular_files_inside_the_expected_directory(self):
        archive = self.root / "bundle.tar.gz"

        def pack(path, kind=tarfile.REGTYPE):
            with tarfile.open(archive, "w:gz") as tar:
                row = tarfile.TarInfo(path)
                row.type = kind
                row.size = 3
                tar.addfile(row, io.BytesIO(b"abc"))
        for path, kind in [("../bad", tarfile.REGTYPE), ("examples/../oops", tarfile.REGTYPE),
                           ("/absolute", tarfile.REGTYPE), ("examples/forge/f", tarfile.SYMTYPE),
                           ("examples/forge/f", tarfile.LNKTYPE), ("examples/.git/config", tarfile.REGTYPE)]:
            pack(path, kind)
            with self.assertRaises(ValueError):
                release.unpack_examples(archive, self.root)
        pack("examples/forge/mark.svg")
        release.unpack_examples(archive, self.root)
        self.assertEqual((self.root / "examples/forge/mark.svg").read_bytes(), b"abc")

    @patch("release.upstream", return_value=(COMMIT, "tree"))
    @patch("release.github")
    @patch("release.subprocess.run")
    def test_requires_verified_immutable_assets_bound_to_the_tag(self, run, github, _upstream):
        github.return_value = {"tagName": TAG, "isImmutable": True, "isDraft": False, "isPrerelease": False}
        names = {release.native_asset(TAG), "install.sh", "schema-paths.json", f"corpospec-examples-{TAG}.tar.gz",
                 f"corpospec-schemas-{TAG}.tar.gz", f"corpospec-schemas-{TAG}.tar.gz.sha256"}
        assets = {}
        for name in names:
            (self.root / name).write_bytes(name.encode())
            assets[name] = hashlib.sha256(name.encode()).hexdigest()
        manifest = self.root / "release.json"

        def save(commit=COMMIT):
            manifest.write_text(json.dumps({"format_version": 1, "version": TAG[1:],
                                            "commit": commit, "assets": assets}))

        save()
        self.assertEqual(release.download(TAG, self.root), COMMIT)
        calls = [call.args[0] for call in run.call_args_list]
        self.assertTrue(any(command[2:4] == ["verify", TAG] for command in calls))
        expected = ["gh", "attestation", "verify", str(manifest), "--repo", "CorpoSpec/corpospec",
                    "--deny-self-hosted-runners", "--source-digest", COMMIT,
                    "--source-ref", f"refs/tags/{TAG}",
                    "--signer-workflow", "CorpoSpec/corpospec/.github/workflows/check.yml"]
        self.assertIn(expected, calls)
        verified = {Path(cmd[4]).name for cmd in calls if cmd[2:4] == ["verify-asset", TAG]}
        self.assertEqual(verified, names | {"release.json"})
        self.assertTrue(all(call.kwargs["check"] for call in run.call_args_list))

        def reject_provenance(cmd, **kwargs):
            if cmd[:3] == ["gh", "attestation", "verify"]:
                raise subprocess.CalledProcessError(1, cmd)

        run.side_effect = reject_provenance
        with self.assertRaises(subprocess.CalledProcessError):
            release.download(TAG, self.root)
        run.side_effect = None
        save("a" * 40)
        with self.assertRaisesRegex(ValueError, "commit"):
            release.download(TAG, self.root)
        save()
        (self.root / "install.sh").write_bytes(b"modified")
        with self.assertRaisesRegex(ValueError, "install.sh"):
            release.download(TAG, self.root)
        for key, value in [("isImmutable", False), ("isDraft", True), ("isPrerelease", True),
                           ("tagName", "v1.2.4")]:
            with patch.dict(github.return_value, {key: value}):
                with self.assertRaisesRegex(ValueError, "immutable"):
                    release.download(TAG, self.root)
        run.side_effect = subprocess.CalledProcessError(1, ["gh"])
        with self.assertRaises(subprocess.CalledProcessError):
            release.download(TAG, self.root)


if __name__ == "__main__":
    unittest.main()
