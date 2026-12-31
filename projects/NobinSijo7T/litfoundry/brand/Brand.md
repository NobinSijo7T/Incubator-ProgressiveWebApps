# LitFoundry Brand Guidelines

## 1. Logo & Usage
- **Primary mark:** [litfoundry-logo.svg](./litfoundry-logo.svg) (`viewBox="0 0 128 128"`, real vector geometry) — An open two-page academic folio paired with an evidence-graph triad (source claim, passage link, synthesized node) on a deep slate ground (`#20252B`).
- **Clear space & sizing:** Maintain at least `25%` of logo width clear space around the emblem. Minimum display size: `24 px` in navigation headers, `16 px` for browser favicons. Use on warm paper (`#F7F7F4`), white (`#FFFFFF`), or deep slate (`#20252B`) backgrounds.
- **Parent organization mark:** [aossie-logo.svg](./aossie-logo.svg) — Placed in the footer and About page at `>= 24 px` height, linking to `https://aossie.org`, without recoloring or modifying AOSSIE's mark.
- **Favicon, PWA & Social Icons:** Stored in [brand/icons/](./icons/) and copied to `static/favicon.svg`, `static/icons/icon-192.png`, `static/icons/icon-512.png`, `static/icons/icon-maskable.png`, and `static/og-image.png` (1200×630 PNG rendered via Playwright Chromium from `litfoundry-logo.svg`).

## 2. Color Palette

### Light Theme (Editorial Warm Paper)
| Token | Hex | Role |
|---|---|---|
| `--background` | `#F7F7F4` | Page canvas |
| `--surface` | `#FFFFFF` | Reading & workspace surface |
| `--surface-subtle` | `#F0F1EC` | Secondary panels & table headers |
| `--foreground` | `#20252B` | Primary body ink (contrast >= 13:1 on `#FFFFFF`) |
| `--muted` | `#5B626A` | Secondary metadata & captions (contrast >= 5.7:1 on `#FFFFFF`) |
| `--border` | `#E4E6E1` | Hairline separators |
| `--primary` | `#39776D` | Verified evidence & primary actions |
| `--primary-foreground` | `#FFFFFF` | Ink on primary actions |
| `--secondary` | `#EAF0ED` | Soft teal surface tint |
| `--accent` | `#D9A76C` | Needs-review highlight & warm brass detail |
| `--danger` | `#C65B5B` | Rejected references & destructive actions |
| `--success` | `#38866B` | Verified quote & completed extraction state |

### Dark Theme (Evening Study Slate)
| Token | Hex | Role |
|---|---|---|
| `--background` | `#15181C` | Page canvas |
| `--surface` | `#1D2228` | Reading & workspace surface |
| `--surface-subtle` | `#252B32` | Secondary panels & table headers |
| `--foreground` | `#EDEFE9` | Primary body ink |
| `--muted` | `#9CA4AE` | Secondary metadata & captions |
| `--border` | `#2E353D` | Hairline separators |
| `--primary` | `#57A497` | Verified evidence & primary actions |
| `--primary-foreground` | `#0F1413` | Ink on primary actions |
| `--secondary` | `#1E2E2B` | Soft teal surface tint |
| `--accent` | `#E0B47D` | Needs-review highlight & warm brass detail |
| `--danger` | `#E07A7A` | Rejected references & destructive actions |
| `--success` | `#55B08F` | Verified quote & completed extraction state |

## 3. Typography
- **UI & Reading Body:** `"Segoe UI", "Inter", system-ui, -apple-system, BlinkMacSystemFont, sans-serif` (weights 400, 500, 600; body `14px–16px`, `line-height: 1.55`). Keeps `"Inter"` in the stack as fallback with zero external font CDNs.
- **Editorial Headings:** `"Georgia", "Iowan Old Style", "Palatino Linotype", serif` (weights 600–700; `20px–48px`) for scholarly titles and workspace headers.
- **Evidence Quotes, Offsets & Identifiers:** `"JetBrains Mono", "Cascadia Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` with `tabular-nums` for page indices, SHA-256 checksums, and character offsets.
