<div name="readme-top"></div>

<div align="center" style="display: flex; align-items: center; justify-content: center; gap: 16px;">
  <img alt="AOSSIE" src="./static/aossie-logo.svg" width="150" />
  <img alt="LitFoundry" src="./static/litfoundry-logo.svg" width="110" />
</div>

&nbsp;

<div align="center">

[![AOSSIE Incubator](https://img.shields.io/badge/AOSSIE-Incubator--ProgressiveWebApps-39776D?style=for-the-badge&labelColor=20252B)](https://github.com/AOSSIE-Org/Incubator-ProgressiveWebApps)

</div>

<p align="center">
  <a href="https://t.me/+bMWGzaMTMa8xN2Ex"><img src="https://img.shields.io/badge/Telegram-black?style=flat&logo=telegram&logoColor=white&color=24A1DE" alt="Telegram"/></a>
  &nbsp;&nbsp;
  <a href="https://x.com/aossie_org"><img src="https://img.shields.io/twitter/follow/aossie_org" alt="X"/></a>
  &nbsp;&nbsp;
  <a href="https://discord.gg/hjUhu33uAn"><img src="https://img.shields.io/discord/1022871757289422898?style=flat&logo=discord&logoColor=white&label=Discord&labelColor=5865F2&color=57F287" alt="Discord"/></a>
  &nbsp;&nbsp;
  <a href="https://www.linkedin.com/company/aossie/"><img src="https://img.shields.io/badge/LinkedIn-black?style=flat&logo=LinkedIn&logoColor=white&color=0A66C2" alt="LinkedIn"/></a>
  &nbsp;&nbsp;
  <a href="https://www.youtube.com/@AOSSIE-Org"><img src="https://img.shields.io/youtube/channel/subscribers/UCKVVLbawY7Gej_3o2WKsoiA?style=flat&logo=youtube&logoColor=white&labelColor=FF0000&color=FF0000" alt="YouTube"/></a>
</p>

---

<div align="center">
<h1>LitFoundry</h1>
<p><strong>Explore literature. Connect evidence. Find research directions.</strong></p>
</div>

**LitFoundry** is an open-source, local-first AI research synthesis Progressive Web App (PWA) developed for **AOSSIE Google Summer of Code 2027 (Idea I1: LLM-powered web app)**. It transforms collections of academic PDFs into structured, searchable, and independently verifiable research profiles, comparison matrices, evidence graphs, and candidate research gaps—running entirely in the browser without a developer-operated backend.

---

## Problem Statement & Intended Users

Generic PDF chatbots often hallucinate citations, merge metrics across incompatible experimental setups, and upload user manuscripts to opaque servers. **LitFoundry** is built for students, researchers, and literature-review authors who need:

- **Evidence traceability:** Every extracted objective, methodology, dataset, finding, and limitation retains verbatim quotes and 1-based PDF page numbers independently checked against stored page text.
- **Local-first ownership:** Imported PDFs, extracted pages, notes, and analysis results live in browser IndexedDB (`Dexie.js`), with full JSON, ZIP, Markdown, CSV, and BibTeX export/restore.
- **Flexible AI execution:** Choose between in-browser WebLLM (`@mlc-ai/web-llm` via WebGPU), local Ollama (`http://localhost:11434/api`), or BYOK cloud adapters (Google Gemini, Groq API, NVIDIA NIM, and custom OpenAI-compatible endpoints) with session-only key storage.

---

## Key Features

- **Research Project Management:** Create, edit, duplicate, archive, search, delete, export, and restore multiple literature-review projects (starts empty; includes an optional, clearly labelled synthetic demonstration loader).
- **Document & Metadata Ingestion:** Drag-and-drop multi-PDF upload with `%PDF-` signature validation, SHA-256 deduplication, PDF.js worker page-by-page extraction, scanned/low-text PDF warnings, BibTeX import, optional browser-side Crossref DOI resolution, and manual metadata editing with review status.
- **PDF Reader & Local Search:** Canvas PDF rendering with zoom, fit-to-width, in-document search, page-level notes, and direct jump-to-page evidence inspection, backed by a MiniSearch full-text chunk index and optional RRF hybrid ranking.
- **Evidence-Verified Staged Analysis:** 17-field `PaperAnalysis` Zod schema + independent quote verifier (`verified` / `unverified` / `rejected`) that normalizes Unicode whitespace and hyphenated line breaks and rejects out-of-range page numbers without silently repairing them.
- **Cross-Paper Comparison & Synthesis:** Configurable comparison matrix with experimental-context warnings plus Stage C/D synthesis distinguishing `agreement`, `contradiction`, `methodological_difference`, and `different_experimental_setting`.
- **Research Gap Explorer & Questions:** 10 gap categories with explicit collection-scope framing (*"Potential gap within your selected collection"*), qualitative evidence strength, accept/reject/save workflow, and linked research question formulation.
- **Interactive Evidence Graph:** `@xyflow/svelte` graph persisted in IndexedDB with node type filters, paper focus mode, jump-to-PDF-page inspection, manual relationship editing, and JSON export.
- **Installable Offline PWA:** Web app manifest, SVG/PNG icons, SvelteKit service worker caching app shell & static assets, responsive desktop/mobile layouts, privacy/terms pages, Share button, and verified AOSSIE Open Collective support link.

---

## Architecture

```mermaid
flowchart LR
  User["Researcher Browser (PWA)"] --> UI["SvelteKit Static UI (Tailwind + Bits UI)"]
  UI --> PDF["PDF.js Worker + Chunker"]
  UI --> Meta["Crossref DOI & BibTeX"]
  UI --> Search["MiniSearch Index"]
  UI --> DB["Dexie.js / IndexedDB (17 Stores)"]
  UI --> PM["LLMProvider Manager"]
  PM --> WebLLM["Browser AI (WebLLM / WebGPU)"]
  PM --> Ollama["Local Ollama REST API"]
  PM --> Cloud["BYOK Cloud (Gemini / OpenAI-Compatible)"]
  PM --> Verifier["Independent Quote Verifier (Zod + Page Text)"]
  Verifier --> DB
  DB --> Graph["@xyflow/svelte Evidence Graph"]
  DB --> Export["Export & Backup (MD / CSV / BibTeX / JSON / ZIP)"]
```

---

## Tech Stack

- **Frontend Framework:** SvelteKit 3 + Svelte 5 + TypeScript 6 (strict)
- **Build & Static Adapter:** Vite 8 + `@sveltejs/adapter-static` (`404.html` SPA fallback, `BASE_PATH` support)
- **Styling & UI:** Tailwind CSS v4, Bits UI, `@lucide/svelte`
- **PDF & Indexing:** `pdfjs-dist`, `minisearch`, Web Crypto API (SHA-256)
- **Storage & Validation:** `dexie` (IndexedDB), `zod`, `jszip`
- **Graph & AI:** `@xyflow/svelte`, `@mlc-ai/web-llm`, Ollama REST API, browser-CORS BYOK cloud adapters
- **Testing:** Vitest, `@testing-library/svelte`, `fake-indexeddb`, Playwright

---

## Getting Started

### Prerequisites

- Node.js `>= 22.17` (verified on Node `v24.19.0`) and npm `>= 10`

### Installation & Local Development

```bash
cd projects/NobinSijo7T/litfoundry
npm install
npm run dev
```

Open `http://localhost:5173`.

### Testing & Quality Checks

Run all checks from `projects/NobinSijo7T/litfoundry`:

```bash
npm run check           # svelte-kit sync + svelte-check
npm run lint            # ESLint across TypeScript & Svelte
npm run test:coverage   # Vitest unit, integration & CC0 evaluation corpus tests
npm run build           # Static production build to build/
npm run test:e2e        # Playwright end-to-end browser tests against static preview
```

For subpath GitHub Pages builds:

```bash
BASE_PATH=/Incubator-ProgressiveWebApps npm run build
```

### Connecting Local Ollama from GitHub Pages

If you access LitFoundry from an HTTPS origin (such as GitHub Pages) while running Ollama locally, start Ollama with allowed browser origins configured:

```bash
OLLAMA_ORIGINS="https://aossie-org.github.io,http://localhost:*" ollama serve
```

---

## Evaluation Corpus Summary

`tests/evaluation/corpus.test.ts` benchmarks ingestion and verification across **3 original CC0-1.0 micro-papers** (`tests/evaluation/corpus-data.ts`) using a deterministic mock provider:

- **Documents:** 3 (synthetic-academic evaluation fixtures, 2 PDF pages each)
- **Observed Citation Verification Rate:** 100% (15/15 cited spans verified against exact page text)
- **Observed Page-Reference Accuracy:** 100% (9/9 primary field checks)
- **Invalid AI Response Rate:** 0% under deterministic fixture responses
- **Limitations:** Small synthetic corpus (3 short documents); does not measure real-world LLM hallucination rates across noisy multi-column scanned PDFs, which require human review and live model evaluation during the GSoC coding period.

---

## Screenshots

### Desktop

| Landing Page | Paper Library | PDF Reader & Extracted Text |
|---|---|---|
| ![Desktop Landing](./screenshots/desktop-landing.png) | ![Desktop Library](./screenshots/desktop-library.png) | ![Desktop Reader](./screenshots/desktop-reader.png) |

### Mobile

| Mobile Landing | Mobile Workspace |
|---|---|
| ![Mobile Landing](./screenshots/mobile-landing.png) | ![Mobile Workspace](./screenshots/mobile-workspace.png) |

---

## Deployment & Demo Status

- **Live Deployment:** Pending repository GitHub Pages activation after PR merge (a CI/CD workflow template is provided in [`docs/github-pages-workflow.yml`](./docs/github-pages-workflow.yml); root `.github/` files were intentionally left untouched per incubator rules).
- **Demo Video:** Pending contributor screen recording demonstrating browser usage, PWA installation, and offline persistence. (Per incubator rules, open the PR as a `WIP:` draft until the live deployment URL and demo video link are added.)

---

## Privacy & Security

- Zero developer-operated servers, accounts, or analytics.
- Cloud BYOK API keys stay strictly in volatile session memory and are never written to IndexedDB, JSON/ZIP exports, or logs.
- Untrusted PDF text is isolated inside `<<<UNTRUSTED_PASSAGE>>>` delimiters and validated with Zod schemas.
- See [`/privacy`](./src/routes/privacy/+page.svelte) and [`security-reviews/security-review.md`](./security-reviews/security-review.md) for full details.

---

## Known Limitations & Roadmap

- **Scanned PDFs:** PDFs lacking an embedded text layer trigger a scanned-document warning; browser-based OCR (e.g., Tesseract.js) is deferred to the GSoC coding period.
- **Browser Embeddings:** Semantic similarity ranking & Reciprocal Rank Fusion scaffolding is implemented (`src/lib/retrieval/semantic.ts`), while bundling/loading an optional Transformers.js embedding model is planned as an opt-in GSoC milestone.
- **Cloud Provider CORS:** Browser-direct cloud adapters depend on official provider CORS support (Google Gemini and OpenAI-compatible endpoints); providers disallowing browser CORS cannot be called without a user-controlled local proxy.

---

## AI Tools Used & Credits

- Built iteratively inside `projects/NobinSijo7T/litfoundry/` with AI coding assistance (full prompt and response history recorded in [`prompts/`](./prompts/)).
- Third-party libraries and licenses are documented in [`CREDITS.md`](./CREDITS.md).
- Contribution agreement: [`CAA.md`](./CAA.md) (contributor must review and fill in username and date before submitting PR).

---

## License

Licensed under the **GNU General Public License v3.0 (GPL v3)**.
© 2026 AOSSIE.
