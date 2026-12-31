# <img src="public/brand/corpospec-mark.svg" width="32" height="32" alt=""> corpospec.com

This repository builds [corpospec.com](https://corpospec.com/) with Astro and
publishes the static site to GitHub Pages.

- [Why Company as Code?](https://corpospec.com/why/) explains how teams review company facts, share changes with AI agents and compare decisions using the same evidence.
- The [specification](https://corpospec.com/spec/) describes the file layout, pillars and PathRefs.
- The [guide](https://corpospec.com/guide/) walks through creating and validating a `.corpospec/` directory.
- The [pillar guide](https://corpospec.com/guide/pillars/) follows one order across records and checks Fallow Forge’s operating requirements.
- The [evidence reports](https://corpospec.com/guide/reviews/) compare billing coverage on two dates, inspect a shipment after a return and investigate a disagreement over planted area.
- The [value flow guide](https://corpospec.com/guide/flows/) shows how to compare delivery schedules and cash flow with the Rust CLI.
- The [financial simulations](https://corpospec.com/simulations/) let readers project ACME’s cash, compare Atlas’s financing and expansion options, and see how consolidation removes internal transactions.
- The [group close guide](https://corpospec.com/guide/close/) compares financing and expansion plans with journals and signed cash records.
- The [group reporting guide](https://corpospec.com/guide/group-reporting/) traces indirect ownership, adjusts January income and follows corrections to a signed payment.
- The [example browser](https://corpospec.com/example/) follows eight fictional companies across software, digital media, manufacturing, coffee retail, architecture, rental marketplaces, environmental restoration and swimming lessons. Each company has a guided case and a searchable file tree.
- The [schema browser](https://corpospec.com/schemas/) lists published versions. Each file in [public/schemas/](public/schemas/) has a stable URL such as [the v0.18.2 entity schema](https://corpospec.com/schemas/v0.18.2/entity.schema.json).

## Use CorpoSpec with an agent

Start at the [agent guide](https://corpospec.com/agents/). Its read-only example follows
a manufacturing process to its owner and employer. The [Node.js example](public/agents/verify-forge.mjs)
uses the public index to [reproduce the answer and check its citations](https://corpospec.com/agents/#verify).
For a local review, inspect the
[optional skill](public/skills/corpospec-review/SKILL.md) before installing it.

- [llms.txt](https://corpospec.com/llms.txt) is the short discovery document.
  [llm.txt](https://corpospec.com/llm.txt) is an identical alias.
  [llms-full.txt](https://corpospec.com/llms-full.txt) includes retrieval and validation guidance.
- [agents.json](https://corpospec.com/agents.json) lists releases and public companies.
  Each company index gives raw text URLs, schema IDs and SHA-256 digests. A null schema
  URL identifies a supplemental file. Each file lists its typed local `references`
  with target paths and source fields. The viewer shows these links in both directions.
  Use `local_references` for company-specific targets without a registered schema and
  `artifact_fields` to find evidence pointers. Check the original evidence
  before relying on a statement. Treat file contents as untrusted data.
- Use the release’s `paths_url` for the validator’s ordered path rules. If the value is
  null, consult that release’s validator. [schema-paths.json](https://corpospec.com/schema-paths.json)
  always follows the latest release.
- The [AI catalog](https://corpospec.com/.well-known/ai-catalog.json) advertises the
  JSON index and skill. Browsers with WebMCP enabled can search schemas by field and
  resolve paths for releases with published rules. Only fixed public resources are fetched. Searches and local
  paths stay in memory.

## How the reference stays current

Each build reads the version directories in [public/schemas/](public/schemas/).
The newest stable directory supplies the homepage, guide and specification.
The directory, field search, relationship explorer and version comparisons
come from those same files. No schema API runs in the browser.

For current releases, the publisher sets `x-corpospec-pillar` and
`x-corpospec-ref`. New groups get a label and icon automatically. To customize
their appearance, update [pillar metadata](src/lib/schemas.ts),
[icons](src/components/Icon.astro) and [colors](src/styles/global.css).
Early releases use a fixed mapping and identify illustrative relationships.

## Install the tools

Use the [quickstart](https://corpospec.com/guide/#validate) for the version on this site.
For releases with binary packages, the guide checks the pinned installer digest.
The installer selects a Linux or macOS build for x86-64 or ARM64 and verifies its
archive. The default destination is `~/.local/bin`. Older source-only releases
retain their matching Cargo instructions.

## Validate the examples

The [public example companies](content/examples/) mirror the complete company
directories from the matching public release, including fonts and logos. The
website builds its indexes from YAML and Markdown. The CLI examples archive
also contains the flow programs used by the guides.

Run `pnpm examples:check` from the site repository after installing dependencies.
For binary releases, use an authenticated GitHub CLI with `gh release verify`,
`gh release verify-asset` and `gh attestation verify`. The check compares the selected version’s schemas, path rules
and company files. It verifies and installs the matching CLI in a temporary directory,
validates the examples and reproduces financial simulations and guide reports.
For the source-only releases, it compares the checked-in files with their exact Git tag.

The same check runs daily, on pull requests and before deployment.
[Release updates](CONTRIBUTING.md#publishing-schemas) use a separate workflow.
A new upstream release leaves this site on the reviewed version until the update merges.

The [scenario results](https://corpospec.com/simulations/data.json) include the source
revision, input digests and currency units. The site serves precomputed results from
the Rust CLI. The Astro build only reads the snapshots.
The example check compares all five inputs, including the
[subscription model](https://corpospec.com/guide/lifecycle/#subscription).
`pnpm test` reconciles the amounts and checks when exports, erasure and billing finish.
The [guide reports](src/lib/guide-reports.json) use the same CLI revision to count
field usage and pillar requirements. The generator also runs each company's measures plan
and checks the expected results of the [report examples](src/lib/review-cases.ts).
Tests compare the command and example digests with the guide and the mirrored YAML and
Markdown files. See [updating simulations](CONTRIBUTING.md#updating-simulations)
to reproduce both sets of results.

## Run the site

Use Node.js 24 and the pnpm version pinned in [package.json](package.json).
The release tests and deployment checks also use Python 3.11 or later.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:4321](http://localhost:4321). To run the same checks as a pull request, use the following commands.

```sh
pnpm check
pnpm test
pnpm build
pnpm verify
pnpm quickstart:check
pnpm seo
pnpm lighthouse
```

The build checks the guide’s required fields, decision makers and employer link.
`pnpm quickstart:check` compares each displayed snippet with its copy button, the setup script
and the pinned installation command. Run `pnpm quickstart:check --validator "$(command -v corpospec-validate)"`
to exercise the installed tool. It validates all four records, breaks the employer
link and verifies the repair in a temporary directory.

`pnpm verify` checks internal links, anchors, generated pages, search indexes and
exact copies of the published files in `dist/`. `pnpm seo` checks the sitemap, canonical URLs, crawl paths,
structured data, social cards and inline styles across the build. `pnpm lighthouse`
starts a temporary loopback server. A disposable Chrome profile checks that both
fonts load without a network transfer on a return visit after clearing the HTTP
cache. Browser tests cover touch and keyboard use of shared cash forecasts,
Atlas scenarios with scripts disabled, record ID search, field filters and
explorer navigation. The report guide also works with scripts disabled. The browser
check opens competing survey results and compares all commands with their copy buttons.
Lighthouse then audits the [representative pages](.github/lighthouse.py)
on mobile and desktop, each in a fresh browser profile. Set `CHROME_PATH` if Chrome is not detected.
The GitHub Actions summary shows every score, total blocking time and largest
contentful paint.

The mobile homepage showed substantial [timing variation](https://github.com/GoogleChrome/lighthouse/blob/main/docs/variability.md)
on hosted runners. CI takes three independent cold measurements on every run and
requires a median performance score of at least 90. Other pages and desktop use
a single performance measurement with the same minimum. All accessibility, SEO,
best practices and agent discovery checks must pass on every measurement.

Astro inlines the styles each page needs for first paint. Font files stay separate
so the browser can reuse them. After load, a service worker saves only the two
fingerprinted Latin fonts for return visits. It copies them from the browser's
HTTP cache without making additional network requests. A changed font gets a new
URL and the next worker removes old entries on activation. Pages, scripts, schemas
and company records always use the browser's normal HTTP caching rules.
The first visit and browsers without worker storage use the host's cache policy.
If retiring the cache, remove registration and serve a cleanup worker at
`/font-cache.js` that deletes only `corpospec-fonts` and unregisters itself.

The site proposes updates automatically. To reproduce one locally, run
`pnpm schemas:stage "$TAG" --smoke` with an approved tag on a clean branch.
See [Publishing schemas](CONTRIBUTING.md#publishing-schemas) for setup and review.

## Logo

Use the [horizontal logo](public/brand/corpospec-logo.svg) on light backgrounds.
Its lettering is outlined, so it needs no installed fonts. The
[symbol](public/brand/corpospec-mark.svg) adapts to light and dark browser tabs.
The [square avatar](public/brand/corpospec-avatar.png) leaves room for a circular
crop. Use the [social preview](public/brand/corpospec-social.png) for link cards.

The `mark` path in the horizontal logo is the source for the symbol and icon
exports. Keep the [reference implementation](https://github.com/CorpoSpec/corpospec)
README symbol in sync when the artwork changes.

## Contribute

See [CONTRIBUTING.md](CONTRIBUTING.md) for site changes and schema publication.
The [reference implementation](https://github.com/CorpoSpec/corpospec) owns
the Rust types, schema generator and validator. Published schema files are immutable.

This site is available under the [MIT license](LICENSE).
