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
and run its checks first. Each website upgrade mirrors the new release’s company
directories including binary assets. Flow programs and top-level license files stay
in the examples archive. The guide report digest covers the YAML and Markdown.
The release check compares every mirrored file, including fonts and logos.

To preview changes from a reviewed local checkout at the same schema version,
run `pnpm examples:sync ../corpospec`. Add `--write` to refresh the local mirror.
The script stops on removals or unknown companies. Preserve previous website URLs in
[example-redirects.json](src/lib/example-redirects.json). Update [the company profiles](src/lib/example-profiles.ts)
when introducing a company or changing a guided case.

## Updating simulations

The [simulation snapshot](src/lib/simulation-data.json) and [guide reports](src/lib/guide-reports.json)
share the public revision used by the guides. Release staging regenerates both
with the verified installer and examples. `pnpm examples:check` reruns these
calculations for binary releases and compares the results byte for byte.
To reproduce results from source, run `pnpm simulations:check ../corpospec` with
Rust installed and a clean, reviewed checkout of the exact revision.

Inspect labels, units and assumptions in the guides. Only the original Atlas
share issue and Launch plan correspond to the journal. The other options are
projections. Check the lifecycle chart against the shutdown guide. The `exiting`
count includes accounts waiting for export and exported accounts waiting for erasure.
The guide checks field usage, pillar requirements and the Forge scenario across all
companies. Review any change in the four qualifying Forge executions.

The [evidence report guide](src/pages/guide/reviews.astro) uses the same release.
The generator runs all eight measures plans and compares selected CLI fields with
[the expected readings](src/lib/review-cases.ts). Keep the examples with unmet checks.
For instance, Fieldwork's arithmetic passes with either survey file, while only one
set of signed observations agrees with the planted area. The examples use synthetic
policies and statements. Retain only public expectations, counts, dates and digests.
Review changed readings against the source before updating the snapshot.
The site verifies the selected release independently of changes on the upstream
branch. Review new examples and guide results together in the next release update.

## Publishing schemas

Published schema directories and versioned path registries are immutable.
Use a new version for corrections. The site only adopts stable, verified
[CorpoSpec releases](https://github.com/CorpoSpec/corpospec/releases).

### Automatic pull requests

[Update CorpoSpec release](.github/workflows/update-release.yml) runs daily at
05:31 UTC. You can also run it from `main` with an optional stable `vX.Y.Z` tag.
Discovery skips drafts, prereleases and mutable releases. The read-only job
verifies the release attestation, asset digests and tagged commit. It also checks
the build provenance of `release.json` against the exact tag and commit, the
public standard’s `.github/workflows/check.yml` and a GitHub-hosted runner.
[Public attestations](https://docs.github.com/en/rest/repos/attestations#list-attestations)
are readable with the workflow’s existing read-only token.
It stages a new schema directory, the matching path rules, examples, reports and
`public/release.json`. It tests the installed validator against the quickstart
and saves a review patch for seven days.

Choose how to open the review.

- If organization policy permits, enable **Allow GitHub Actions to create and
  approve pull requests** in the repository’s Actions settings and set the
  repository variable `CORPOSPEC_UPDATE_USE_GITHUB_TOKEN=true`. The workflow
  only opens PRs. A maintainer approves the [resulting check runs](https://docs.github.com/en/actions/concepts/security/github_token).
- For checks that start unattended, install a dedicated GitHub App on this
  repository with **Contents** and **Pull requests** read and write access.
  Set the variable `CORPOSPEC_UPDATE_APP_CLIENT_ID` and the Actions secret
  `CORPOSPEC_UPDATE_APP_PRIVATE_KEY`. The App takes precedence.
- With both variables unset, download the run’s `release-patch` artifact.
  Apply `git apply --index release.patch` on a fresh branch at the run’s
  commit and open the review manually.

A separate job checks the base and patch paths. It preserves any open release
proposal, including maintainer edits. When no proposal is open, it creates a pull
request on a fresh branch. Failed tests or deployment checks flag the proposal as
a draft. Only this job receives write access and, when configured, the App key.

### Local reproduction

Start on a clean branch from `main` with the site dependencies installed.
Use Git and an authenticated GitHub CLI with `release verify`, `release verify-asset`
and `attestation verify`.
The following commands select the newest stable release and exercise the rendered guide.

```sh
TAG=$(python3 -B .github/release.py latest)
if [ -n "$TAG" ]; then
  pnpm schemas:stage "$TAG" --smoke
fi
```

You can also specify a reviewed tag directly. The commands never overwrite a
published schema version. Compare `public/schema-paths/$TAG.json` with the rolling
`public/schema-paths.json`. Check the [agent walkthrough](src/pages/agents/index.astro)
and the [guide](src/pages/guide/index.astro) against the examples. The quickstart test
compares displayed commands and copy buttons as text. It never executes a command from HTML.

Run the [site checks](README.md#run-the-site). After committing, run
`pnpm verify --base origin/main` to compare newly added schema trees with the official
tags and confirm previous publications remain unchanged. Review the release manifest,
new schemas, example changes and simulation outputs together.

Pages publishes from `main` after merge. Check the version index, the versioned raw
files and the matching `https://corpospec.com/release.json`. Older HTML references
remain available at their original URLs and stay outside the current sitemap.

## Reporting problems

For a broken page or example, include the URL, the schema version, what you
expected and a minimal way to reproduce the problem. Keep sensitive details out
of public reports. Use GitHub's private vulnerability reporting option when available.
