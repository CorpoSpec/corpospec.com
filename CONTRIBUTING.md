# Contributing to corpospec.com

Use this repository for the website, documentation and example companies.
Propose changes to the Rust types, validator or schema generator in
[CorpoSpec/corpospec](https://github.com/CorpoSpec/corpospec).

## Site changes

1. Branch from `main`. Keep each pull request focused on one change.
2. Follow the [local setup](README.md#run-the-site) and preview the affected pages.
3. Run the [site checks](README.md#run-the-site). Check the rendered links and
   run any commands you changed. For example changes, [validate all example companies](README.md#validate-the-examples).
4. Use [Conventional Commits](https://www.conventionalcommits.org/) and include
   the affected URLs and validation results in the pull request.

Use fictional company records. Remove local paths, credentials and identifying
details from examples, logs and screenshots.

## Updating examples

Make sample data changes in the [public standard](https://github.com/CorpoSpec/corpospec/tree/main/examples)
and run its checks first. From this site, compare the two trees with `pnpm examples:sync ../corpospec`.
Use `pnpm examples:sync ../corpospec --write` to copy the ordered `schema-paths.json` registry and reviewed YAML and Markdown from
that checkout. The command leaves binary assets, licenses and CLI flow scenarios alone.
Review moved files manually and preserve any previous website URLs in
[example-redirects.json](src/lib/example-redirects.json). Update [the company profiles](src/lib/example-profiles.ts)
to change the guided cases or introduce a new company. Confirm the comparison reports no differences.
After a data change, refresh the [CLI reports and simulations](#updating-simulations) from the same checkout.

## Updating simulations

The [simulation snapshot](src/lib/simulation-data.json) and [guide reports](src/lib/guide-reports.json)
share the public standard revision used by the guides. Use a **clean, reviewed checkout** of that
revision with Git, Node.js and Rust installed. The following command builds and runs the CLI.

```sh
pnpm simulations:check ../corpospec
```

When the CLI or examples change, review the upstream changes first. Use the
published tag or a reviewed commit on the public main branch after that tag
that still declares the same version. The pinned checkout must match the schemas,
path rules and five input files used by the freshness check. Run
`pnpm simulations:check ../corpospec --write` against the new checkout. Inspect the diff,
check the labels, units and assumptions in the pages and close guide, then rerun the
command without `--write` and run `pnpm test`. Only the original Atlas share issue and
Launch plan correspond to the journal. The other options are projections.

`pnpm examples:check` compares the five input digests against the public examples
without executing upstream code. Changes to the calculations alone require a manual refresh.

The lifecycle chart uses `flow compare examples/flows/subscription.json` from the same
revision. Check the monthly balances against the shutdown guide. The `exiting` count
includes accounts waiting for export and exported accounts waiting for erasure.

The same `simulations:check` command runs `report fields` across the eight companies and
`report pillars --check` for each one. The pillar and lifecycle guides use those totals.
`pnpm test` compares the report revision and the digest of all mirrored examples,
then checks each company's record and requirement counts against the website.
Revisit the stricter Forge scenario if its four qualifying executions change.

The [evidence report guide](src/pages/guide/reviews.astro) uses the same checkout.
The generator runs all eight measures plans and compares selected CLI fields with
[the expected readings](src/lib/review-cases.ts). Keep the examples with unmet checks.
For instance, Fieldwork's arithmetic passes with either survey file, while only one
set of signed observations agrees with the planted area. The examples use synthetic
policies and statements. Retain only public expectations, counts, dates and digests.
Review changed readings against the source before updating the snapshot.
When the public branch advances beyond the pinned revision, the freshness check
also compares company records and the JSON programs used by the guides.

## Publishing schemas

Published directories in `public/schemas/` are immutable. Use a new version for corrections.
Follow the [upstream release procedure](https://github.com/CorpoSpec/corpospec/blob/main/CONTRIBUTING.md#publishing-schemas)
and wait for the tag workflow to pass.

Run `pnpm schemas:latest` to check for a newer stable tag. The read-only
`pnpm examples:check` also compares the schema directory, path rules and all public example
records against the standard. Pages runs this on every pull request and before
deployment. A daily check at 06:17 UTC catches upstream changes between builds.

The check uses the standard's `main` branch to include corrections between
releases. If that branch has moved to another version, it fetches the published
tag instead. A missing tag, a newer stable release, or differences in the
examples or schemas fail the check. Follow the staging instructions for a new
release or [sync just the examples](#updating-examples) for a data correction.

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

[Sync the examples](#updating-examples) and public path index from a checkout of the same stable tag.
Commit both `public/schema-paths/$TAG.json` and the rolling copy at `public/schema-paths.json`.
The sync checks that the previous release has a byte-identical snapshot before advancing the rolling copy.
Keep existing snapshots unchanged. For releases without published rules, leave `paths_url` null.
Pin the release in [the quickstart](src/pages/guide/index.astro) and refresh the
[simulation revision](#updating-simulations) used by the installation and checkout commands.
After building the site, run `pnpm quickstart:check ../corpospec` on that clean,
reviewed checkout. Check that the broken link fails and the repaired copy passes.
CI compares the displayed code and copy buttons as text. It never executes a copied command.
Check the [agent walkthrough](src/pages/agents/index.astro) against a real example
and run `pnpm test`, `pnpm build`, `pnpm seo` and `pnpm lighthouse`. Keep the
versioned schema directories immutable. Older HTML references remain available
with their original URLs and are excluded from the current sitemap.
Run the [site checks](README.md#run-the-site). Submit a pull request containing
the new directory and matching examples. Include the tag, upstream commit, schema count and
archive digest. CI compares newly committed versions with the official tag and
rejects changes to previous versions. To repeat that comparison locally after
committing, run `pnpm verify --base origin/main` with an up-to-date base.

The Pages workflow publishes from `main`. After merge, check the version index,
the search results and the raw files at `https://corpospec.com/schemas/$TAG/`.

## Reporting problems

For a broken page or example, include the URL, the schema version, what you
expected and a minimal way to reproduce the problem. Keep sensitive details out
of public reports. Use GitHub's private vulnerability reporting option when available.
