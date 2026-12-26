# What the app does

[Versão em português](funcionalidades.md) · [Back to the README](../README.en.md)

In 3 frames:

| 1. Import | 2. Correct | 3. Summary |
| --- | --- | --- |
| ![Import screen: sample CSV chosen, detected-format review panel open before confirming](screenshots/en/fluxo-completo-1-importar.png) | ![Correct screen: one transaction's category manually changed in the iu-select, "edited" badge visible on the row](screenshots/en/fluxo-completo-3-corrigir.png) | ![Summary screen: monthly summary sheet ready to print, with month total, per-category totals and top expenses](screenshots/en/fluxo-completo-5-resumo.png) |

![GIF of the full flow: import, categorize, correct and export](screenshots/en/fluxo-completo.gif)

| Mobile (360px) — imported | Mobile (360px) — learned rule | Mobile (360px) — categories | Desktop — corrected | Desktop — monthly summary for print |
| --- | --- | --- | --- | --- |
| ![Mobile 360px, CSV imported](screenshots/en/mobile-360-tema-claro.png) | ![Mobile 360px, rules panel](screenshots/en/mobile-360-regras.png) | ![Mobile 360px, categories panel](screenshots/en/mobile-360-categorias.png) | ![Desktop, corrected transaction](screenshots/en/desktop-corrigido.png) | ![Desktop, monthly summary ready to print](screenshots/en/desktop-resumo-mensal.png) |

The flow: import a statement → automatic keyword-based
categorization → a **summary by category** with the grand total front and
center (one big number, the biggest expense right below it, per-category
detail after the transaction list) → correct one category
via the `iu-select` (ng-m3) → the correction becomes a learned rule,
visible in the rules panel, taking priority over the default rule the
next time a transaction with the same description appears. Each learned
rule can be **edited** (change its match pattern or its category) or
**deleted**/removed (with a confirmation step before removing) right in
that panel — see the rules panel screenshot above. The **Export CSV** button downloads the transactions
currently visible on screen (respects active search/filters) as a CSV with
columns `data;descricao;valor;categoria;etiquetas;nota;identificador`, `;`
separator, decimal comma and a UTF-8 BOM
(opens correctly in pt-BR Excel), filename stamped with today's date. Categories themselves are
editable in the **Categories** panel: create a new one, rename it (the
change propagates to transactions and rules that already used the old
name), or archive it (it disappears from new selection options but never
erases history). All of this persists in the browser: reloading the page
keeps transactions, rules, categories and the month chosen in the filter;
if the browser's storage is unavailable (private tab) or full, a discreet
warning tells you instead of the app breaking, with a **Download backup**
button to keep what is on screen but did not fit. You can use
the app in two tabs: a change in one shows up in the other, and neither erases
the other's work. The **Delete everything** button
(with a confirmation step) clears everything at once, including custom
categories. The **Printable monthly summary** button opens a sheet with
the month's total, total per category and the biggest expenses, with its
own print stylesheet (`@media print`) that isolates just that sheet onto a
single A4 page and hides the on-screen controls — the **Print** button
triggers the browser's print/PDF dialog.

The screen is never blank: empty, loading, and error are explicit states
(not broken screens) — full spec in
[`estados.md`](estados.md) (Portuguese), with dedicated
screenshots at `screenshots/mobile-360-vazio.png`,
`mobile-360-carregando.png`, and `mobile-360-erro.png`.

A **How it works** panel (4 steps: import, review, correct,
export) opens on its own on the first desktop visit (never on a touch screen) and reopens via the
**Help** button in the header or the `?` shortcut. It
documents **keyboard review** of the transaction list: the whole table
is a single `Tab` stop, `↑`/`↓` moves focus between rows, `←`/`→`
between columns, `Enter` starts editing the row at the category selector
(then `Tab` to split, tag and annotate) and `Esc` leaves it. It also
documents the **undo** shortcut (`Ctrl`/`Cmd`+`Z`, undoes the last
category correction or rule edit/removal). It closes with `Esc`, the
close button, or clicking outside the panel:

![Mobile help panel: 4 usage steps and the keyboard-shortcut table, including ↑/↓ for keyboard review and Ctrl+Z for undo](screenshots/en/mobile-360-ajuda.png)

## What else it does

- **Summary by category.** Below the transaction table, a bar chart shows how
  much each category weighs (amount and percentage next to each bar), with the
  same filters as the list. The equivalent table, with the number of
  transactions, sits behind "View as a table", and the
  spending limits are in the same block:

  ![Bar chart by category, mobile 360px](screenshots/en/mobile-360-grafico-categoria.png)

- **Several statement formats accepted.** Besides the standard CSV layout,
  import handles a header with preamble lines before the table and
  Latin-1-encoded files (not just UTF-8), and names exactly which column was
  missing when a file doesn't match what's expected — no need to manually
  reformat the statement before importing. It reads quoted fields, currency
  symbols and any thousands style, picking the decimal separator from the
  whole column. A type column with D/C gives an unsigned amount its sign,
  and a line without that mark is rejected instead of becoming income.
  What is still in doubt (a lone `1.234`) is not guessed: the preview shows how
  many lines were ignored, which ones and why. Statement balance lines are left
  out too, with the reason. When a date could be day/month or month/day, the preview shows how it was read and lets
  you switch; if one only exists with the month first (`12/15/2026`), the app reads it that way and says so.
- **OFX statement import.** The same import button accepts `.ofx` files in
  both formats banks export — 1.x (SGML) and 2.x (XML) — reading date,
  description, amount and the transaction identifier (FITID); the identifier
  also feeds the duplicate-transaction detection, so reimporting the same
  statement doesn't double the list even if the description changes slightly
  between exports. The decimal separator follows the CSV rule, and an amount in doubt shows up in the preview, as do a file cut short, a date that does not exist and an entry without a description. An invalid file or one with no transactions shows a clear
  error, same as CSV.
- **Import several files at once.** Pick or drag up to 12 files (CSV and OFX
  mixed) at once: a queue shows the progress and the result for each file
  (how many new transactions, how many duplicates were skipped, or the
  reason for an error — one invalid file doesn't block the others), with a
  single confirmation at the end summing the total. A duplicate between two
  files in the same batch is also discarded, not just against what already
  existed. Canceling at any point (including mid-processing) never applies a
  partial import.
- **Large statements.** 5,000 rows import and reload in under 3 seconds and are filtered in under 300 ms. The table
  shows 50 rows at a time, but keyboard, totals, export and the count read by screen readers cover the whole list.
- **Undo a whole import.** The history lists every imported file with the time,
  how many transactions came in and how many duplicates were skipped. "Undo"
  removes only the ones that came from that file; if you already corrected,
  split, tagged or annotated any of them, or if another file had some of them too,
  it asks first. Ctrl+Z brings everything back, edits included, even if you have
  imported the file again since. Transactions from before the history existed stay in the list and can't be undone separately.
- **Duplicate transaction warning.** If a transaction that was already
  imported shows up again (same date, description and amount), a warning
  appears on the review screen before confirming the import, with the option
  to skip the duplicates (default) or import all of them anyway. Two equal
  purchases on the same day are not mixed up: the bank identifier counts, along
  with date and amount, or else the number of occurrences. When in doubt,
  the preview says so and offers "Skip possible duplicates":
  already on when everything new in the file matches the list except for the
  identifier (banks that change identifiers on every download). The same option
  shows up when importing several files and when merging a backup copy.
- **Offer to create a rule when correcting.** Correcting a transaction's
  category offers to apply the same correction at once to every other
  transaction with the same description, not just the one that was
  corrected:

  ![Offer to apply the correction to every transaction with the same description, mobile 360px](screenshots/en/mobile-360-oferta-regra.png)

- **Save and load rules as a file.** The rules panel downloads a `.json`
  file with every learned rule and also loads a file saved earlier (shows
  how many rules will come in and only replaces the current ones after
  confirming); a file with an unknown format version or corrupted JSON is
  rejected with a clear warning, without changing anything.
- **Category limits.** Each category can get an optional monthly limit; a progress bar shows how much of it has already been spent this
  month and changes state (within the limit, close to it or over
  it). Spending is the same figure used by the budget and the biggest
  expense: income is left out. With all months on screen, the most recent one is used, and the
  panel says which. A limit covers the whole month: searching or filtering by
  amount, tag or category does not change its spending:

  ![Category limits with a progress bar, mobile 360px](screenshots/en/mobile-360-metas-categoria.png)

- **Total monthly budget ("how much can I still spend").** Besides the
  category limits, an optional total budget for the whole month: the top
  of the summary shows how much has been spent so far (income is left out; a
  refund lowers the spending of its category), how much is left and
  how much that allows per day until the end of the month, with a bar whose
  state (within budget, running low or over budget) always shows as text and an
  icon, never color alone. With no budget set, the block invites you to set
  one instead of making up a number, and with no transactions in the current
  month it says how far the data goes and what to import; a month that has already ended never
  shows "per day" (there is no rest of the month left in it). It's included
  in the printable summary and in the backup file:

  ![Total monthly budget, mobile 360px](screenshots/en/mobile-360-orcamento-mes.png)

- **Comparison with the previous month.** The monthly summary shows which
  categories rose and fell the most compared to the previous month, side by
  side with each one's total:

  ![Comparison with the previous month, mobile 360px](screenshots/en/mobile-360-comparativo-mes-anterior.png)

- **Year summary.** "View the whole year", under "Recent months", opens the
  categories month by month with total and average, each month's spending and
  balance and, in words, which month was the highest. The figures are the same as
  in each month's summary, the average counts only the months with transactions
  and the screen says how many there are. You can switch years and print
  everything on a landscape A4 sheet. On a phone, each category opens its months:

  ![Year summary, categories month by month](screenshots/en/desktop-resumo-ano.png)

  ![Year summary, mobile 360px](screenshots/en/mobile-360-resumo-ano.png)

- **Recurring charges.** With 2 or more months imported, the
  summary detects subscriptions and monthly charges (same description,
  similar amount, consecutive calendar months) and shows the average amount,
  last month, how many months in a row, the monthly total and a 12-month
  projection — with a warning when the amount rose more than 10% compared to
  the previous month. Charges with the same description within a month are
  added up, and a subscription with no charge in the last imported month or the
  one before it leaves the list. "Not recurring" removes the item from the list and the
  choice is remembered.
- **Pick up where you left off.** Reloading the page or coming back another
  day keeps transactions, rules, categories, limits and the month chosen in
  the filter — all saved in the browser's `localStorage` (see "Privacy" at
  the top).
- **Two CSV exports**, not just one: the transactions visible on screen
  (respecting active search/filters) and, separately, the monthly summary by
  category — both with a `;` separator, decimal comma and a UTF-8 BOM so they
  open correctly in pt-BR Excel. Text a spreadsheet would read as a formula
  gets a leading apostrophe, removed when the file is imported back. The
  `identificador` column keeps a reimported split transaction from being
  counted twice. The CSV does not bring back splits, tags, notes or corrected
  categories; when there are any, the screen points to the backup copy, which
  keeps everything.
- **Tags and a note per transaction.** Besides the category, each transaction
  can get free-form tags (e.g. "travel", "reimbursable", "home") and a short
  note, edited right on the row, with suggestions from tags already used as
  you type. The filter bar gets a filter by tag and the summary gets a
  collapsed "By tag" block with the total for each one and the option to
  rename or remove a tag across every transaction at once. Both columns are
  included in the CSV export and in the full backup copy.

## Light and dark themes

The app follows the operating system's theme and also lets you switch it
manually, with controls reviewed to work in both themes:

| Light | Dark | Dark, with the previous-month comparison |
| --- | --- | --- |
| ![Light theme, mobile 360px](screenshots/en/mobile-360-tema-claro.png) | ![Dark theme, mobile 360px](screenshots/en/mobile-360-tema-escuro.png) | ![Dark theme on desktop, showing the comparison with the previous month](screenshots/en/desktop-tema-escuro-comparativo-mes-anterior.png) |
