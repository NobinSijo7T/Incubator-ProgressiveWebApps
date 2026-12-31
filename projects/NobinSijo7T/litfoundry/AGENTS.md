# AGENTS.md: LitFoundry

Context and engineering rules for AI coding agents working inside `projects/NobinSijo7T/litfoundry/`.

## What LitFoundry is

LitFoundry is an open-source, local-first AI research synthesis Progressive Web App (PWA) incubated for AOSSIE (Google Summer of Code 2027, Idea I1). It transforms collections of academic PDFs into structured, searchable, and independently verified research profiles, comparison matrices, evidence graphs, and candidate research gaps—entirely in the browser with no developer-operated backend.

## Technology Stack

- **Framework:** SvelteKit 3 + Svelte 5 (Runes) + TypeScript 6 (strict mode)
- **Build & Static Adapter:** Vite 8 + `@sveltejs/adapter-static` (`fallback: '404.html'`)
- **Styling & UI:** Tailwind CSS v4 + Bits UI + `@lucide/svelte`
- **PDF Engine:** `pdfjs-dist` (local Vite-bundled worker)
- **Local Persistence:** IndexedDB via `dexie` (17 versioned object stores with migrations)
- **Validation & Search:** `zod` + `minisearch`
- **Evidence Graph:** `@xyflow/svelte`
- **AI Providers:** Unified `LLMProvider` abstraction supporting `@mlc-ai/web-llm` (WebGPU), Ollama REST API, and BYOK cloud adapters (Google Gemini, OpenAI-compatible)
- **Testing:** Vitest + `@testing-library/svelte` + `fake-indexeddb` + Playwright

## Commands

Run from `projects/NobinSijo7T/litfoundry/`:

- **Install dependencies:** `npm install` (or `npm ci` in CI)
- **Run dev server:** `npm run dev`
- **Type check:** `npm run check`
- **Lint:** `npm run lint`
- **Unit, integration & evaluation tests:** `npm test` (or `npm run test:coverage`)
- **Production static build:** `npm run build` (set `BASE_PATH=/Incubator-ProgressiveWebApps` for subpath GitHub Pages deployment)
- **Preview built static site:** `npm run preview`
- **End-to-end tests:** `npm run test:e2e`

## Folder Structure

```text
litfoundry/
├── brand/                # SVG logos, palette & typography spec (Brand.md)
├── docs/                 # GitHub Pages CI/CD workflow template
├── prompts/              # Sequentially numbered prompt & response logs
├── static/               # Web app manifest, favicon, logos, PWA PNG icons
├── src/
│   ├── app.css           # Light/dark editorial design tokens
│   ├── app.html          # Shell HTML & manifest/favicon links
│   ├── service-worker.ts # SvelteKit offline shell & static asset caching
│   ├── lib/
│   │   ├── analysis/     # Evidence verification engine & staged pipeline
│   │   ├── components/   # Workspace panels, PDF viewer, graph, footer, SEO
│   │   ├── config/       # Centralized APP_CONFIG constants & thresholds
│   │   ├── db/           # Dexie schema v1->v2, quota handling, transactions
│   │   ├── demo/         # Opt-in clearly-labelled synthetic demo loader
│   │   ├── export/       # Markdown, CSV, BibTeX, JSON, ZIP backup & restore
│   │   ├── graph/        # Deterministic evidence graph builder
│   │   ├── metadata/     # Crossref DOI resolver & BibTeX parser
│   │   ├── models/       # LLMProvider contract, ProviderManager, adapters, prompts
│   │   ├── pdf/          # Validator, SHA-256 hash, PDF.js extractor & chunker
│   │   ├── retrieval/    # MiniSearch index, RRF hybrid ranking, semantic helper
│   │   ├── schemas/      # Zod validation schemas for AI outputs & backups
│   │   ├── stores/       # Client-side reactive AppState ($state)
│   │   ├── types/        # Strict TypeScript domain models
│   │   └── utils/        # IDs, text normalization, sanitization, delimiters
│   └── routes/           # Static routes: /, /workspace, /privacy, /terms, /about
└── tests/
    ├── unit/             # Pure logic unit tests
    ├── integration/      # IndexedDB + pipeline integration tests
    ├── evaluation/       # CC0-1.0 evaluation corpus benchmark
    └── e2e/              # Playwright browser tests
```

## Non-Negotiable Invariants

1. **No Backend:** Never add server routes (`+server.ts`), SSR runtime requirements, hosted databases, or LLM proxy endpoints. Everything must build via `@sveltejs/adapter-static` and run in the browser.
2. **Evidence Verification Integrity:** Every AI-extracted quote must be independently checked against stored extracted page text (`verifyQuoteAgainstPages`). Never auto-verify semantic approximations, never silently repair out-of-range page numbers, and always keep `verified`, `unverified`, and `rejected` evidence visually distinct.
3. **1-Based PDF Page Numbering:** All UI labels, citations, and reader links use physical 1-based PDF page indices.
4. **Prompt Injection Isolation:** Wrap all untrusted paper text in `<<<UNTRUSTED_PASSAGE>>>` delimiters and validate every model output with Zod schemas before persistence.
5. **Key & Privacy Safety:** Never store cloud API keys in IndexedDB (`assertSafeSettingKey`), `localStorage`, project exports, ZIP backups, prompts, or console logs. Keep BYOK keys strictly in session memory.
6. **Honest Gaps & Metrics:** Never fabricate data, fake inference/download progress, or claim a candidate collection gap proves absence across all scientific literature. Always preserve experimental-context differences during cross-paper synthesis.
7. **Repo Scope:** Only modify files inside `projects/NobinSijo7T/litfoundry/`. Never modify root files or other contributors' directories.
