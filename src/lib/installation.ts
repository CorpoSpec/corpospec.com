import { existsSync, readFileSync } from "node:fs";
import simulation from "./simulation-data.json" with { type: "json" };
import { latestVersion } from "./schemas.ts";

type Release = { format_version: number; version: string; commit: string; assets: Record<string, string> };

export function instructions(tag: string, commit: string, manifest?: Release) {
  const repository = "https://github.com/CorpoSpec/corpospec";
  if (!/^v\d+\.\d+\.\d+$/.test(tag) || !/^[a-f0-9]{40}$/.test(commit)) {
    throw new Error("Invalid release coordinates.");
  }
  // Published source-only versions still need a working guide.
  if (!manifest && (tag === "v0.19.0" || tag === "v0.20.0")) {
    return {
      binary: false,
      install: `cargo install --locked --git ${repository}.git --rev ${commit} corpospec-validate`,
      examples: `git clone ${repository}.git
cd corpospec
git checkout --detach ${commit}
cargo build --locked -p corpospec-cli --target-dir target
export PATH="$PWD/target/debug:$PATH"`,
    };
  }
  if (manifest?.format_version !== 1 || manifest.version !== tag.slice(1) || manifest.commit !== commit) {
    throw new Error("Pin the installer and the guide to the same release.");
  }
  function download(name: string, command: string) {
    const hash = manifest?.assets[name];
    if (!hash || !/^[a-f0-9]{64}$/.test(hash)) throw new Error("Missing release digest for " + name);
    return `(
  set -e
  file=$(mktemp)
  trap 'rm -f "$file"' EXIT
  curl -fsSL ${repository}/releases/download/${tag}/${name} -o "$file"
  echo "${hash}  $file" | shasum -a 256 -c -
  ${command}
)`;
  }
  return {
    binary: true,
    install: 'export PATH="$HOME/.local/bin:$PATH"\n' + download("install.sh", `sh "$file" --version ${manifest.version}`),
    examples: download(`corpospec-examples-${tag}.tar.gz`, 'tar -xzf "$file"'),
  };
}

const tag = latestVersion();
export const setup = instructions(tag, simulation.revision,
  existsSync("public/release.json") ? JSON.parse(readFileSync("public/release.json", "utf8")) : undefined);
