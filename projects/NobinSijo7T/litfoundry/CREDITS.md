# Third-Party Credits & Licensing

LitFoundry is licensed under the **GNU General Public License v3.0 (GPL v3)** and contributed to AOSSIE.
All runtime and build dependencies listed below are open-source and GPL-v3-compatible.

## Runtime Libraries

| Package | Author / Maintainer | Source | License |
|---|---|---|---|
| Svelte & SvelteKit | Svelte Contributors | https://github.com/sveltejs/svelte & https://github.com/sveltejs/kit | MIT |
| Tailwind CSS | Tailwind Labs | https://github.com/tailwindlabs/tailwindcss | MIT |
| Bits UI | Huntabyte & Bits UI Contributors | https://github.com/huntabyte/bits-ui | MIT |
| Lucide Icons (`@lucide/svelte`) | Lucide Contributors | https://github.com/lucide-icons/lucide | ISC |
| PDF.js (`pdfjs-dist`) | Mozilla Foundation | https://github.com/mozilla/pdf.js | Apache-2.0 |
| Dexie.js | David Fahlander | https://github.com/dexie/Dexie.js | Apache-2.0 |
| Zod | Colin McDonnell | https://github.com/colinhacks/zod | MIT |
| MiniSearch | Luca Ongaro | https://github.com/lucaong/minisearch | MIT |
| WebLLM (`@mlc-ai/web-llm`) | MLC AI Contributors | https://github.com/mlc-ai/web-llm | Apache-2.0 |
| Svelte Flow (`@xyflow/svelte`) | webkid / xyflow | https://github.com/xyflow/xyflow | MIT |
| JSZip | Stuart Knightley & JSZip Contributors | https://github.com/Stuk/jszip | MIT / GPL-3.0 |

## Brand & Visual Assets

| Asset | Author | Source | License |
|---|---|---|---|
| `litfoundry-logo.svg`, favicons, PWA icons | LitFoundry Contributor | Original work created for this project | GPL-3.0 (assigned to AOSSIE via `CAA.md`) |
| `aossie-logo.svg` | AOSSIE | `public/aossie-logo.svg` in `AOSSIE-Org/Incubator-ProgressiveWebApps` | AOSSIE / GPL-3.0 |

## Typography & Fonts

LitFoundry uses system humanist sans-serif, serif, and monospace stacks (`Segoe UI`, `Inter`, `Georgia`, `JetBrains Mono` / `ui-monospace`) with no external font CDNs or bundled proprietary fonts.

## Evaluation Corpus

| Asset | Author | Source | License |
|---|---|---|---|
| `tests/evaluation/corpus-data.ts` (3 benchmark micro-papers) | LitFoundry Contributor | Authored directly for deterministic testing | CC0-1.0 (Public Domain Dedication) |

## External Optional Services (User-Triggered Only)

- **Crossref REST API** (`https://api.crossref.org/works/`): Optional user-triggered DOI metadata lookup from the browser.
- **Ollama Local API** (`http://localhost:11434/api`): Optional user-configured local model inference.
- **Google Gemini / OpenAI-Compatible APIs**: Optional user-configured BYOK cloud inference. No API keys or model weights are bundled in this repository.
