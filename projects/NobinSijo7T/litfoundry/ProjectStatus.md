# Project Status

Against AOSSIE's [project requirements](https://github.com/AOSSIE-Org/Info/blob/main/ProjectRequirements.md).

- **Project:** litfoundry
- **Status:** incubating (`projects/NobinSijo7T/litfoundry/`)
- **Types:** web
- **Last checked:** 2026-12-31

## Start

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| BRAND-01 | The project has a logo in SVG format. | Met | [`brand/litfoundry-logo.svg`](./brand/litfoundry-logo.svg) (`viewBox="0 0 128 128"`, original vector SVG) |
| BRAND-02 | The project has favicons and icons. | Met | [`brand/icons/`](./brand/icons/) and [`static/icons/`](./static/icons/) (`favicon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable.png`, `og-image.png`) |
| BRAND-03 | The project has a color palette. | Met | [`brand/Brand.md`](./brand/Brand.md) & [`src/app.css`](./src/app.css) (light & dark tokens) |
| BRAND-04 | The project has a typography. | Met | [`brand/Brand.md`](./brand/Brand.md) (system sans with `Inter` fallback, editorial serif, tabular monospace; zero third-party font CDNs) |
| BRAND-05 | A `Brand.md` file describes all of the above. | Met | [`brand/Brand.md`](./brand/Brand.md) (logo, clear space, icons, palette, typography) |
| BRAND-06 | All of the above are in a `brand` folder. | Met | [`brand/`](./brand/) (`Brand.md`, `litfoundry-logo.svg`, `aossie-logo.svg`, `icons/`) |
| REPO-01 | The README has no TODOs left. | Met | [`README.md`](./README.md) contains no `TODO` or `{repo}` placeholders |
| REPO-02 | The README has no broken links. | Not checked | Local relative links verified on disk; external Telegram/social invite links require manual browser check |
| REPO-03 | The README shows the project's logo. | Met | [`README.md`](./README.md) displays `./static/aossie-logo.svg` and `./static/litfoundry-logo.svg` |
| REPO-04 | The README explains how to build, run and test the project. | Met | [`README.md`](./README.md) documents `npm install`, `npm run dev`, `check`, `lint`, `test:coverage`, `build`, `test:e2e` |
| REPO-05 | The README links to the project's own Discord channel, if it has one, and not only to our server. | Needs a person | Links to AOSSIE Discord server (`https://discord.gg/hjUhu33uAn`); contributor/admins add channel link if created |
| REPO-06 | `AGENTS.md` has meaningful instructions, specific to the project. | Met | [`AGENTS.md`](./AGENTS.md) |
| TEST-01 | A testing framework is configured. | Met | [`vitest.config.ts`](./vitest.config.ts) & [`playwright.config.ts`](./playwright.config.ts) |
| TEST-02 | At least one test exists. | Met | 12 Vitest files (42 tests) + [`tests/e2e/litfoundry.spec.ts`](./tests/e2e/litfoundry.spec.ts) |
| WEB-01 | The favicon is set and renders correctly. | Met | [`static/favicon.svg`](./static/favicon.svg) & PNG icons linked in [`src/app.html`](./src/app.html) & [`static/manifest.webmanifest`](./static/manifest.webmanifest) |
| WEB-02 | All metadata and SEO content is filled in correctly. | Met | [`src/lib/components/SeoHead.svelte`](./src/lib/components/SeoHead.svelte) sets unique `<title>`, `description`, `canonical`, `theme-color`, and `lang="en"` |
| WEB-03 | The title, description and logo show correctly when the URL is shared on Discord, X, LinkedIn and similar. | Needs a person | `og:*`, `twitter:card=summary_large_image`, and 1200×630 [`static/og-image.png`](./static/og-image.png) configured; verify live preview after GitHub Pages deployment |
| WEB-04 | The footer has AOSSIE's logo. | Met | [`src/lib/components/AppFooter.svelte`](./src/lib/components/AppFooter.svelte) renders `aossie-logo.svg` (`h-7`, 28 px) linking to `https://aossie.org/` |

## Release

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| CODE-01 | Values that someone may want to change are named and kept in configuration, and there are no unexplained literals. | Met | [`src/lib/config/app-config.ts`](./src/lib/config/app-config.ts) |
| CODE-02 | Building and running the project gives no warnings. | Met | `npm run check`, `npm run lint`, and `npm run build` pass with 0 errors and 0 warnings |
| TEST-04 | Unit tests and property tests cover more than 90% of the code. | Met | `npm run test:coverage` enforces 90% threshold in `vitest.config.ts`; measured `90.7%` statements, `92.76%` lines across 12 files (42 tests) |
| TEST-05 | The tests are neither trivial nor tautological: they fail when the code is wrong. | Met | Tests validate invariants, error paths, migrations, and caught real `overwrite_existing`, `fetch`, and `DataCloneError` bugs |
| AUDIT-01 | At least one peer has used every feature, inspected the code and reported the findings. | Needs a person | Pending external peer audit via AOSSIE Discord ([`audit/peer-audit-notes.md`](./audit/peer-audit-notes.md)) |
| AUDIT-02 | The peer's audit report and your remediation report are in an `audit` folder. | Not met | [`audit/`](./audit/) currently contains notes only; peer audit and remediation reports pending |
| SEC-01 | An AI security review was done with the `security-review` skill. | Met | [`security-reviews/security-review.md`](./security-reviews/security-review.md) |
| SEC-02 | Its findings were fixed or explained, with the `security-remediation` skill. | Met | [`security-reviews/security-review_remediations.md`](./security-reviews/security-review_remediations.md) |
| SEC-03 | The review and the remediation report are published in a `security-reviews` folder. | Met | [`security-reviews/`](./security-reviews/) contains both reports |
| WEB-10 | It has a Social Share Button. | Met | Share popover & native Web Share API in [`src/lib/components/AppFooter.svelte`](./src/lib/components/AppFooter.svelte) |
| WEB-11 | It has a Support Us Button, if the project's mentors agree. | Needs a person | Support AOSSIE button linking to `https://opencollective.com/aossie` in `AppFooter.svelte`; confirm mentor approval |

## Launch

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| LAUNCH-01 | The project was shared with developers, clubs and organizations likely to use it. | Needs a person | Contributor action after Release items are finished |
| LAUNCH-02 | X and LinkedIn followers were invited to try the project and to star, fork or watch its repo. | Needs a person | Contributor action |
| LAUNCH-03 | At least one blog post for end users is published on the blog of a community member. | Needs a person | Contributor action |
| LAUNCH-04 | A video for end users is on AOSSIE's YouTube channel. | Needs a person | Contributor action (also required for incubator PR graduation) |
| LAUNCH-05 | The project was launched on Product Hunt. | Needs a person | Contributor action |
| LAUNCH-06 | The project was posted on Hacker News. | Needs a person | Contributor action |
| LAUNCH-07 | The project was announced on BetaList. | Needs a person | Contributor action |
| LAUNCH-08 | The project was shared in r/SideProject. | Needs a person | Contributor action |
| LAUNCH-09 | The launch was announced on X. | Needs a person | Contributor action |
| LAUNCH-10 | The launch was announced on LinkedIn. | Needs a person | Contributor action |
| LAUNCH-11 | Each announcement was shared on our Discord. | Needs a person | Contributor action |

> Note: Also sign [`CAA.md`](./CAA.md) (GitHub username and date) and add the live deployment URL + demo video link to [`README.md`](./README.md) before marking the PR ready for review.
