# Contributing to corpospec.com

Use this repository for the website, documentation and example companies.
Propose changes to the Rust types, validator or schema generator in
[CorpoSpec/corpospec](https://github.com/CorpoSpec/corpospec).

## Site changes

1. Branch from `main`. Keep each pull request focused on one change.
2. Follow the [local setup](README.md#run-the-site) and preview the affected pages.
3. Run `pnpm check` and `pnpm build`. Check the rendered links and run any
   commands you changed. For example changes, [validate both snapshots](README.md#validate-the-examples).
4. Use [Conventional Commits](https://www.conventionalcommits.org/) and include
   the affected URLs and validation results in the pull request.

Use fictional company records. Remove local paths, credentials and identifying
details from examples, logs and screenshots.

## Publishing schemas

Published directories under `public/schemas/v*/` are immutable. Corrections
require a new version. Follow the
[upstream publishing procedure](https://github.com/CorpoSpec/corpospec/blob/main/CONTRIBUTING.md#publishing-schemas)
to prepare a new version and submit it for review in a separate site pull request.

## Reporting problems

For a broken page or example, include the URL, the schema version, what you
expected and a minimal way to reproduce the problem. Keep sensitive details out
of public reports. Use GitHub's private vulnerability reporting option when available.
