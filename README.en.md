# Transaction Categorizer

[Leia em português](README.md) · [What it does](docs/features.en.md) · [Development](docs/development.en.md)

Import a bank statement (CSV or OFX) and see where the money went. The app suggests a category for each transaction,
learns from your corrections and shows a budget, the trend over the months and a comparison with the previous month.
Screen in English or Portuguese, light or dark, on the phone and on the desktop.

**Your data never leaves the browser:** there is no server, and everything is stored only on your device.

![Importing a statement, reviewing it, correcting a category and exporting](docs/screenshots/en/fluxo-completo.gif)

Built with Angular 22 (standalone and Signals), TypeScript and [ng-m3](https://github.com/israelclucena/ng-m3), my
Material 3 component library. The data on screen is made up.

## Three technical decisions

1. **When in doubt, a row does not become wrong money.** Is `1.234` a thousand or one and a bit? The whole column
   decides the decimal separator, the date order and the sign. What is still ambiguous is left out, with the row
   number and the reason.
2. **5,000 transactions without freezing.** One Material select per row took 14 s to open 1,000 of them. Now the table
   draws one page and the select exists only in the row being edited; keyboard, totals and screen reader still cover
   the whole list, and a browser test measures the time.
3. **Two open tabs do not erase each other.** Each write merges what the tab changed with what is stored at that moment,
   and undo reverts only what that action changed.

The others are in [docs/development.en.md](docs/development.en.md#architecture-decisions).

## How to run

```bash
git clone https://github.com/israelclucena/categorizador-transacoes.git
cd categorizador-transacoes
npm install
npm start        # http://localhost:4200, then "Load sample data"
npm test         # unit and component tests
npm run e2e      # full flow in the browser (once, before: npx playwright install chromium)
```

## License

[MIT](LICENSE)
