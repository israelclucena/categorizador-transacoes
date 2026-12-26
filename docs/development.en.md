# Development

[Versão em português](desenvolvimento.md) · [Back to the README](../README.en.md)

## Static build / local demo

`npm run build` produces a fully static site at
`dist/categorizador-transacoes/browser/` with `<base href="./">` (relative,
instead of Angular's default `/`) — it works behind any plain static
server, no `ng serve` or server-side routing needed (there's no `Router`,
it's a single component). It does need an actual HTTP server, even the
simplest one (`npm run demo` below, or a plain `python3 -m http.server`):
opening `index.html` directly as a local file (`file://`) does not work —
the browser blocks the main bundle script with a CORS error.

```bash
npm run build         # generates dist/categorizador-transacoes/browser/
npm run demo          # serves dist/ on an ephemeral port (Ctrl+C to stop)
npm run demo:smoke    # same, but automated: opens the home page, imports
                      # the sample CSV with real Playwright, and closes everything itself
```

Production bundle size (`npm run build`, measured 2026-12-26): **670 kB**
raw / **145 kB** estimated transfer for the initial load, already including the
service worker from the "Install as an app" section below, plus about 26 kB for
the texts of the language in use. The other language, the printable summary,
the year summary and the split-transaction panel only download when needed. That is under the 700 kB
warning in `angular.json`, which `scripts/eval_pacote_inicial.py` enforces.

### Presentation page

[`public/apresentacao/`](../public/apresentacao/index.html) is a one-screen
static landing page (pt + [en](../public/apresentacao/index.en.html)): what
the app does, the 3 steps (import/correct/export), and a real demo
screenshot. Own composition, no new dependency; after `npm run build` it
becomes a sibling of the app's `index.html` in
`dist/categorizador-transacoes/browser/apresentacao/`, and the "Try the
demo" button (`../index.html`) is a relative link to the real demo in the
same directory.

### Publishing to a static page host (GitHub Pages etc.)

`npm run build:pages` generates `dist/pages/`, ready to deploy on a plain
static-page host (GitHub Pages, Netlify, S3...), with the
**presentation page as the site's entry point** (not the demo directly):

```
dist/pages/
├── index.html          # presentation (pt) — site entry point
├── index.en.html       # presentation (en)
├── apresentacao.css
├── screenshot-demo.png
├── screenshot-demo.en.png
├── 404.html            # static-host fallback (= index.html)
└── app/                # full Angular build (the demo itself)
```

The presentation's "Try the demo" button points to `app/index.html`
inside `dist/pages/` (instead of `../index.html`, which only makes sense
inside the `dist/categorizador-transacoes/browser/` produced by the
regular `npm run build`).

```bash
npm run build:pages                              # default BASE_HREF: ./
BASE_HREF=/categorizador-transacoes/ npm run build:pages  # GitHub Pages project site
```

`BASE_HREF` controls the app's `<base href>` inside `app/`: defaults to
`./` (relative to `app/` itself, works at any subpath without knowing the
final deploy path); set to an absolute path (e.g.
`/categorizador-transacoes/`) it becomes `/categorizador-transacoes/app/`
— meant for a GitHub Pages project site, which is served under that fixed
subpath. **This command only produces the local build — it does not
publish or push anything.**

## Install as an app

The production build (`npm run build` or `npm run build:pages`) generates an
installable PWA: `public/manifest.webmanifest` (name, 192/512px icons plus
"maskable" variants for Android, light/dark theme colors) + Angular's
official service worker (`@angular/service-worker`, configured in
`ngsw-config.json`). Chrome/Edge desktop shows an install icon in the
address bar; Android offers "Add to Home screen"; iOS Safari offers "Add to
Home Screen" from the share menu.

After the first visit (online), the whole app shell — HTML, CSS, JS, and the
embedded sample CSV — gets cached locally and **the app opens and works
without internet**, including importing the sample and seeing the summary.
Data you import stays only in the browser's `localStorage` (it never goes
through the service worker's network cache — only the app's own static
files are cached). When a new version is published, a discreet "New version
available: reload" banner appears — the service worker already downloaded
the update in the background, reloading the page is all it takes. Works the
same way when published under a subpath (`npm run build:pages`).

```bash
npm run build                           # generates the manifest + service worker in dist/
node scripts/e2e-instalar-offline.mjs   # proof: loads, cuts the network, reloads and uses the app offline
```

## Tests

```bash
npm test             # vitest — unit + component tests
npm run build        # production build
npm run lint         # eslint (flat config, angular-eslint)
npm run evals        # runs ALL scripts/eval_*.py, fails if any of them fails
npm run verificar    # lint + tests + build + evals in one command
npm run e2e          # Playwright/Chromium — full end-to-end flow (ng serve)
npm run demo:smoke   # Playwright/Chromium — same basic flow, against the static build
```

Current state: unit test suite, lint and production build all green (run
`npm test`/`npm run lint`/`npm run build` to see the current scoreboard),
e2e with **≥10 assertions green across 2 consecutive runs** (`npm run
e2e`; drives the real flow in a Chromium browser, kills the temporary `ng
serve` at the end) and `demo:smoke` green (static build home opens
without errors, imports the sample CSV, serves on an ephemeral port and
closes the server at the end). `npm run verificar` is the single command
that checks lint+tests+build and then **every** `scripts/eval_*.py` (via
`npm run evals`, `scripts/run-evals.mjs`) — if any eval fails, `verificar`
exits non-zero, so one change can't break another's eval without anyone
noticing. Runs the same locally and in CI.

Browser tests use the Playwright from this `package.json`. The first time, download its Chromium with
`npx playwright install chromium` (or point `PW_EXECUTABLE` to an installed Chrome). `npm run evals` also needs
Python 3 with `pyyaml` and `pillow`, and the screenshots GIF needs `ffmpeg`.

### CI

The workflow in `.github/workflows/ci.yml` runs lint, tests and the production build on every push and pull
request and, in a second job, the browser tests against the build: full flow, 5,000-row statement and static demo.

Coverage:
- `CsvParserService` — parsing valid CSV, quotes, decimal and thousands values,
  dates, and the reason for each ignored line.
- `CategorizerService` — keyword-based categorization rules, covering merchants and terms from Portuguese
  and English (US, UK and Irish) statements. Each word has its own way of matching: short ones only
  as whole words ("CURRENT" is not "rent"); long ones also when banks glue them to another word
  ("HOSPITALDALUZ").
- `RulesService` — rules learned from manual corrections, priority,
  reordering, and persistence (reload keeps rules, `limpar()` also clears
  what's saved).
- `ExportService` — CSV generation (RFC4180: quoting fields with commas/
  quotes, accented characters preserved, empty category/description, CRLF
  line endings) and the Blob-based download.
- `PersistenceService` — reading/writing `localStorage`, round-tripping
  transactions and rules, corrupted JSON or malformed items not breaking
  anything (filtered out instead), and unavailable storage (blocked or over
  quota) never throwing — the app just falls back to memory-only.
- `duas-abas.spec.ts` — two tabs editing at once, **Delete everything** and undo across
  tabs, data from a future version preserved, and full storage.
- `desfazer-renomear-lote.spec.ts` — undo after renaming a category (also from
  another tab), nothing pointing to a missing category, batch rechecked on
  confirm, and budget spending.
- `sequencias-aleatorias.spec.ts` — hundreds of random action sequences (fixed
  seed) in one and two tabs: undoing everything returns to the start.
- `trocas-entre-navegadores.spec.ts` — hundreds of random sequences of
  statements, exported CSV and backup copies between two browsers: the balance is
  always that of the transactions each one received. The cases with no exchange
  between them live in `extratos-em-dois-navegadores.spec.ts`.
- `importar-de-novo.spec.ts` — what is a duplicate, what is only similar and what
  has to keep coming in, including data from the first version.
- `contas-que-batem.spec.ts` — balance, summary, limits, budget, exports and
  printout all agree, to the cent.
- `idioma/textos.spec.ts`, `tela-em-ingles.spec.ts` and `troca-de-idioma.spec.ts`
  — both languages have exactly the same keys, no Portuguese is left on the
  English screen in the main flows, and switching languages halfway changes
  nothing that is saved.
- `App` — the full import → categorize → correct flow, including an
  assertion against the real DOM (each row's `<select>` must reflect the
  transaction's actual category, not just internal state), the summary's
  headline number, clicking Export CSV, reloading the page while keeping
  transactions/corrections, and the **Delete everything** confirmation flow (ask,
  cancel, confirm and clear both the screen and persisted storage).
- **E2E (`scripts/e2e-fluxo-completo.mjs`)** — import → categorize →
  correct → export in a real Chromium browser, including the exported CSV
  download, AA contrast on the main texts, and no horizontal overflow at
  360px. Scored eval: `python3 scripts/eval_e2e_fluxo_completo.py`.
- **Language E2E (`scripts/e2e-idioma.mjs`)** — first visit, remembered choice,
  switching halfway, axe and 360px in both languages and both themes, and both
  languages offline. Scored eval: `python3 scripts/eval_idioma.py`.
- **States E2E (`scripts/e2e-estados.mjs`)** — empty, loading (with an
  artificial delay on the example CSV fetch), and error (aborted fetch) in a
  real Chromium browser, including AA contrast and no horizontal overflow at
  360px for all three. Scored eval: `python3 scripts/eval_estados_vazio_erro_carregando.py`.
- **Monthly summary E2E (`scripts/e2e-resumo-mensal.mjs`)** — import → open
  the summary → generate a real PDF with `page.pdf()` → check it has
  exactly 1 page (two independent signals: counting `/Page` objects and the
  `/Count` key on the root `/Pages` dict). Scored eval:
  `python3 scripts/eval_resumo_mensal_impressao.py`.
- **Year summary E2E (`scripts/e2e-resumo-ano.mjs`)** — every month in the table
  against that month's printed sheet, headers in the accessibility tree, axe and
  360px in both languages and both themes, years with 1 and 2 months, and the
  PDF. Scored eval: `python3 scripts/eval_resumo_ano.py`.

## Architecture decisions

- **Two rule layers, not one.** `CategorizerService` holds fixed
  keyword-based rules (the initial domain knowledge); `RulesService` holds
  rules learned from user corrections, which take priority over the fixed
  ones. Keeping them separate avoids mixing user-learned behavior with the
  base catalog, and lets learned rules be reordered or removed without
  touching the base rules.
- **Signals for all state, no RxJS.** State (`transactions`, `rules`) lives
  in `signal`/`computed`; there's no `Observable` on the main path. For an
  app this size, Signals avoid subscribe/unsubscribe ceremony and match the
  ng-m3 convention.
- **Initial bundle with only the components in use.** ng-m3 registers every
  Material component at once; the 24 modules this app does not use stay out of
  the bundle (`externalDependencies` in `angular.json`) and point to an empty
  module in the `index.html` importmap. When you start using another ng-m3
  component, remove its module from both lists. Splitting, the printable
  summary and the year summary are loaded only when opened.
- **Language changes what you read, never what is stored.** The texts live in one
  file per language (`src/app/idioma/`), loaded on demand; English is typed
  against Portuguese, so a missing key does not compile. Built-in categories
  keep their Portuguese name as the stored key and are only translated on
  screen, so rules, limits, filters, exports and backups work across languages.
- **Priority by list order, not timestamp.** `RulesService.sugerir` walks
  the list in order and the first matching rule wins; new rules are inserted
  at the top. This gives the user explicit control (move a rule up/down)
  instead of an implicit "most recent wins" heuristic.
- **One hero number in the summary, detail behind a disclosure.** Instead of
  a grid of equal-weight cards for every category, the grand total becomes
  one big headline number, with the biggest expense right below it and the
  per-category breakdown after the transaction list — the user sees the
  answer before asking for the detail. What is seldom used (importing several
  files, the data backup, category and amount filters) stays collapsed.
- **Server-less export.** `ExportService.gerarCsv` builds the CSV in memory
  (no backend) and `baixarCsv` triggers the download via `Blob` + a
  temporary link; the app stays 100% client-side.
- **Failure-tolerant persistence, not all-or-nothing.** `PersistenceService`
  probes `localStorage` once (private browsing or a browser blocking storage
  never breaks anything) and wraps every read/write in `try/catch` —
  corrupted JSON, an unexpected item shape, or exceeding quota just make the
  app fall back to memory-only, never throwing for the caller. Every
  absorbed failure is exposed through `aviso()` (a signal) so the screen can
  warn discreetly instead of silently doing nothing. Saved data uses a
  `{ versao, dados }` envelope, but data saved by an earlier app version
  (no envelope) still loads normally — only an unknown future version gets
  ignored (with a warning), and its original content is moved to another key
  before anything is written. With two tabs open, each write merges what the tab
  changed with what is on disk (`juntar.ts`: the last change per field wins, and
  deleting beats editing), and the `storage` event updates the other tab. `RulesService` and `App` call it right after
  each mutation (no `effect()`, so the moment data gets saved stays
  deterministic and easy to test).
- **One Material select at a time.** With one select per row, 1,000 transactions took 14 s to show up. Each row's
  category is a button, and the select is created when the row is being edited. `e2e-extrato-grande.mjs` times
  importing, reloading, searching and filtering 5,000 rows and fails if it slows down again.
- **The screen is made of small services.** `app.ts` connects the screen to services that live and die with it:
  import, filters, corrections, undo, monthly summary and trend (`providers` in `App`).

## Screenshots

```bash
npm run screenshots         # Portuguese screens, in docs/screenshots/
npm run screenshots:fluxo   # the frames and the GIF of the flow (needs ffmpeg)
npm run screenshots:en      # the same screens in English
```

## Features and the eval that proves each one

Every feature has its own scored test in `scripts/`:

| Feature | Eval |
| --- | --- |
| Summary by category | `scripts/eval_resumo_categoria_tela.py` |
| Keyboard review | `scripts/eval_navegacao_linhas_teclado.py` |
| Undo | `scripts/eval_desfazer_correcao.py` |
| Edit/delete rules | `scripts/eval_regras_editar_apagar_desfazer.py` |
| Chart by category | `scripts/eval_dados_exemplo.py` |
| Several statement formats | `scripts/eval_importar_csv_formatos.py`, `scripts/eval_importar_formatos_extrato.py`, `scripts/eval_linhas_ignoradas.py` |
| OFX statement import | `scripts/eval_importar_ofx.py` |
| Import several files at once | `scripts/eval_importar_lote.py` |
| Undo a whole import | `scripts/eval_historico_importacoes.py` |
| Duplicate transaction warning | `scripts/eval_avisar_transacao_repetida.py` |
| Offer to create a rule when correcting | `scripts/eval_oferta_regra.py` |
| Save/load rules as a file | `scripts/eval_regras_salvar_carregar_arquivo.py` |
| Category limits | `scripts/eval_meta_categoria.py` |
| Total monthly budget ("how much can I still spend") | `scripts/eval_orcamento_mes.py` |
| Comparison with the previous month | `scripts/eval_comparativo_mes_anterior.py` |
| Year summary | `scripts/eval_resumo_ano.py` |
| Recurring charges | `scripts/eval_recorrentes.py` |
| Pick up where you left off | `scripts/eval_persistencia_local.py`, `scripts/eval_duas_abas.py` |
| CSV export (transactions and monthly summary) | `scripts/eval_export_resumo.py` |
| Tags and a note per transaction | `scripts/eval_etiquetas_nota.py` |
| 5,000-row statement | `scripts/eval_extrato_grande.py` |
| Touch targets and browser details | `scripts/eval_detalhes_da_tela.py` |
| Screen in English or Portuguese | `scripts/eval_idioma.py` |
