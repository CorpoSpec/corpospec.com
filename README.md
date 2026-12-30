# <img src="public/brand/corpospec-mark.svg" width="32" height="32" alt=""> corpospec.com

This repository builds [corpospec.com](https://corpospec.com/) with Astro and
publishes the static site to GitHub Pages.

- The [specification](https://corpospec.com/spec/) describes the file layout, pillars and PathRefs.
- The [guide](https://corpospec.com/guide/) walks through creating and validating a `.corpospec/` directory.
- The [example](https://corpospec.com/example/) shows selected files from [ACME](content/examples/acme/). [Creator ACME](content/examples/creator-acme/) models a creator business.
- The [schema browser](https://corpospec.com/schemas/) lists published versions. Each file in [public/schemas/](public/schemas/) has a stable URL such as [the v0.18.2 entity schema](https://corpospec.com/schemas/v0.18.2/entity.schema.json).

## Validate the examples

Install the validator from the [CorpoSpec Rust workspace](https://github.com/CorpoSpec/corpospec)
with a current stable Rust toolchain. Run the following from the root of this site repository.

```sh
cargo install --locked --git https://github.com/CorpoSpec/corpospec.git corpospec-validate
corpospec-validate validate . --corpospec-dir content/examples/acme
corpospec-validate validate . --corpospec-dir content/examples/creator-acme
```

The snapshots target earlier schema versions. A newer validator may report
version warnings and completeness suggestions. In a repository with its own
`.corpospec/manifest.yaml`, run `corpospec-validate validate .`.

## Run the site

Use Node.js 24 and the pnpm version pinned in [package.json](package.json).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:4321](http://localhost:4321). Run `pnpm check` for diagnostics
and `pnpm build` to generate the site in `dist/`.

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
