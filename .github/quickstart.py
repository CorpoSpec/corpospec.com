"""Verify the rendered guide. Never run shell commands copied from HTML."""
import argparse
import json
import subprocess
from html.parser import HTMLParser
from pathlib import Path
from tempfile import TemporaryDirectory

SITE = Path(__file__).resolve().parents[1]
FILES = (
    ".corpospec/manifest.yaml",
    ".corpospec/entity/company.yaml",
    ".corpospec/people/team/alex-chen.yaml",
    ".corpospec/governance/decisions/0001-adopt-corpospec.md",
)


class Snippets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.snippets = {}
        self.label = self.visible = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "button" and "data-copy" in attrs:
            if self.label is not None:
                raise ValueError(f"No code block for {self.label}")
            self.label = attrs["aria-label"].removeprefix("Copy ")
            if self.label in self.snippets:
                raise ValueError(f"Duplicate copy button for {self.label}")
            self.snippets[self.label] = attrs["data-copy"]
        if tag == "pre" and self.label:
            self.visible = []

    def handle_data(self, text):
        if self.visible is not None:
            self.visible.append(text)

    def handle_endtag(self, tag):
        if tag == "pre" and self.visible is not None:
            if "".join(self.visible) != self.snippets[self.label]:
                raise ValueError(f"Copy button differs from the displayed code for {self.label}")
            self.visible = self.label = None


def installation(revision, release):
    if not release:
        return ("cargo install --locked --git https://github.com/CorpoSpec/corpospec.git "
                f"--rev {revision} corpospec-validate")
    if release["commit"] != revision:
        raise ValueError("Installer and guide revisions differ")
    version = release["version"]
    digest = release["assets"]["install.sh"]
    return f"""export PATH="$HOME/.local/bin:$PATH"
(
  set -e
  file=$(mktemp)
  trap 'rm -f "$file"' EXIT
  curl -fsSL https://github.com/CorpoSpec/corpospec/releases/download/v{version}/install.sh -o "$file"
  echo "{digest}  $file" | shasum -a 256 -c -
  sh "$file" --version {version}
)"""


def read_guide(html, revision, release):
    page = Snippets()
    page.feed(html)
    page.close()
    if page.label is not None:
        raise ValueError(f"No code block for {page.label}")
    snippets = page.snippets
    missing = set(FILES) - snippets.keys()
    if missing:
        raise ValueError(f"Missing quickstart files: {sorted(missing)}")
    files = {path: snippets[path] for path in FILES}
    directories = "mkdir .corpospec &&\nmkdir -p " + " ".join(str(Path(p).parent) for p in FILES[1:])
    setup = ["(", "set -e", directories + " || exit 1"]
    for path, contents in files.items():
        if "EOF_FILE" in contents.splitlines():
            raise ValueError(f"Unexpected heredoc delimiter in {path}")
        setup.extend([f"""cat > "{path}" <<'EOF_FILE'""", contents, "EOF_FILE"])
    expected = {
        "Terminal": directories,
        "Setup script": "\n".join([*setup, ")"]),
        "Installation": installation(revision, release),
        "Validation": "corpospec-validate validate .",
    }
    for label, command in expected.items():
        if snippets.get(label) != command:
            raise ValueError(f"Check the quickstart command for {label}")
    return files


def build_validator(checkout, revision):
    """Only invoked with an explicit, reviewed public toolchain checkout."""
    def git(*args):
        return subprocess.check_output(["git", *args], cwd=checkout, text=True).strip()

    if git("rev-parse", "HEAD") != revision or git("status", "--porcelain"):
        raise ValueError(f"Use a clean checkout of the public standard at {revision}")
    subprocess.run(["cargo", "build", "--locked", "-p", "corpospec-validate", "--target-dir", "target"],
                   cwd=checkout, check=True)
    return checkout / "target/debug/corpospec-validate"


def smoke_test(validator, files):
    with TemporaryDirectory() as tmp:
        for path in FILES:
            file = Path(tmp) / path
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text(files[path] + "\n", encoding="utf-8")

        def validate(expected):
            run = subprocess.run([validator, "validate", "."], cwd=tmp, text=True,
                                 stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            message = "entity/missing" if expected else "All validations passed."
            if run.returncode != expected or message not in run.stdout:
                raise ValueError(f"Expected validation exit {expected}. Got {run.returncode}\n{run.stdout}")

        validate(0)
        person = Path(tmp) / FILES[2]
        original = person.read_text(encoding="utf-8")
        person.write_text(original.replace("employer: entity/acme-corp", "employer: entity/missing"),
                          encoding="utf-8")
        validate(1)
        person.write_text(original, encoding="utf-8")
        validate(0)
    print("Validated the four records, the broken employer link and the repair.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    tools = parser.add_mutually_exclusive_group()
    tools.add_argument("checkout", type=Path, nargs="?", help="Build the validator from a reviewed checkout")
    tools.add_argument("--validator", type=Path, help="Run the installed validator from a verified release")
    args = parser.parse_args()
    revision = json.loads((SITE / "src/lib/simulation-data.json").read_bytes())["revision"]
    manifest = SITE / "public/release.json"
    release = json.loads(manifest.read_bytes()) if manifest.exists() else None
    files = read_guide((SITE / "dist/guide/index.html").read_text(encoding="utf-8"), revision, release)
    print("Checked the displayed records, setup script, installation and validation commands.")
    if args.checkout:
        smoke_test(build_validator(args.checkout.resolve(), revision), files)
    elif args.validator:
        smoke_test(args.validator.resolve(), files)
