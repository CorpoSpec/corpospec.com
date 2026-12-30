# Contributing to corpospec.com

Use this repository for the website, documentation and example companies.
Propose changes to the Rust types, validator or schema generator in
[CorpoSpec/corpospec](https://github.com/CorpoSpec/corpospec).

## Site changes

1. Branch from `main`. Keep each pull request focused on one change.
2. Follow the [local setup](README.md#run-the-site) and preview the affected pages.
3. Run the [site checks](README.md#run-the-site). Check the rendered links and
   run any commands you changed. For example changes, [validate both snapshots](README.md#validate-the-examples).
4. Use [Conventional Commits](https://www.conventionalcommits.org/) and include
   the affected URLs and validation results in the pull request.

Use fictional company records. Remove local paths, credentials and identifying
details from examples, logs and screenshots.

## Publishing schemas

Published directories in `public/schemas/` are immutable. Use a new version for corrections.
Follow the [upstream release procedure](https://github.com/CorpoSpec/corpospec/blob/main/CONTRIBUTING.md#publishing-schemas)
and wait for the tag workflow to pass.

Run `pnpm schemas:latest` to check for a newer stable tag. A separate scheduled
workflow runs the same read-only check each weekday. It reports a newer version
with a failing status and a staging command. This check runs independently of pull requests.

On a new branch from `main`, set `TAG` to the approved `vX.Y.Z` tag.
With Git and an authenticated GitHub CLI, run the following command.

```sh
pnpm schemas:stage "$TAG"
```

It resolves the official tag, finds the successful tag run and downloads its
`schemas-$TAG` artifact. For offline use, unpack the trusted artifact in a
separate directory. Keep the archive and its `.sha256` file together, then run

```sh
pnpm schemas:stage "$TAG" --archive "$ARTIFACT_DIR/corpospec-schemas-${TAG}.tar.gz"
```

Both commands verify the archive digest, complete `SHA256SUMS` manifest, schema
IDs and JSON-LD context before writing `public/schemas/$TAG/`. They leave Git
staging, review and publication to the maintainer.

Run the [site checks](README.md#run-the-site). Submit a pull request containing
only the new directory. Include the tag, upstream commit, schema count and
archive digest. CI compares newly committed versions with the official tag and
rejects changes to previous versions. To repeat that comparison locally after
committing, run `pnpm verify --base origin/main` with an up-to-date base.

The Pages workflow publishes from `main`. After merge, check the version index,
the search results and the raw files at `https://corpospec.com/schemas/$TAG/`.

## Reporting problems

For a broken page or example, include the URL, the schema version, what you
expected and a minimal way to reproduce the problem. Keep sensitive details out
of public reports. Use GitHub's private vulnerability reporting option when available.
