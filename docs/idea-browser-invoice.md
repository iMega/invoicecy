# Browser invoice MVP

## Scope

The follow-up request replaces the initial local-storage product with a
minimal HTML + JavaScript form and browser printing. No account, database,
autosave, document history, backup, numbering automation or server contract.
All entered values live in the current tab and disappear on reload.
Target: GitHub Pages, https://in.imega.ru.

## Source review

- `../mygarage/store/company.go`: company name, address, phone, email,
  ΦΠΑ and ΑΦΤ, technician name, speciality and registry number.
- `../mygarage/store/invoice.go`: integer cents, quantity multiplication,
  round each line, then VAT on subtotal, then grand total.
- `../mygarage/web/templates/repair_form.html`: editable invoice lines,
  quantities, net prices, totals; originally Bootstrap/HTMX from CDNs.
- `../mygarage/web/templates/invoice.html`: A4, Greek/English labels,
  company header, invoice number, quantity/description/price/euro/cent
  columns, signature captions. Reuse these visual conventions.
- `../mygarage/docs/handlers.go`: server-side SQLite reads and Go
  rendering, with a 14-line print limit. Replace with DOM rendering and
  natural multi-page table flow; never truncate rows.
- Vehicle plate and mileage remain optional. Repair workflow, calendar,
  Drive integration, attachments and server backups are outside scope.

## Decisions

- Buildless static files, no runtime dependencies, trackers or CDNs.
- Classic deferred scripts allow both file opening and static hosting.
- Decimal input is parsed as integers; BigInt intermediates avoid binary
  floating point rounding. Quantity: up to 3 decimals; EUR price: 2;
  VAT: 2. Round half up per line, then once per VAT rate subtotal.
- Preview and print share one DOM. Print CSS removes application controls,
  uses A4, repeats table headings and avoids breaking ordinary rows.
- Numbers are entered manually, including any prefix. Reprinting never
  changes the number. No suggestion of legally guaranteed compliance.
- Logo is read locally in memory; only PNG/JPEG/WebP up to 2 MiB.
- GitHub Actions deploys static assets; CNAME declares `in.imega.ru`.
  Actual domain configuration and deployment depend on GitHub/DNS access.

## Validation

- `npm test`: 9/9 passed, Node.js 24.1.0.
- `PLAYWRIGHT_CHANNEL=chrome npm run test:browser`: 9/9 passed.
- `node --check app.js`, `node --check calculate.js`: passed.
- Short invoice PDF: 1 A4 page, expected customer, number, line and
  total 29.37; application controls absent.
- 80-line invoice PDF: 5 pages; every item found in extracted PDF text,
  table headings repeated on item pages, final total 969.47.
- Rendered actual PDFs to PNG and inspected short document,
  continuation page and final totals page. No clipping observed.
- Mobile viewport 390 × 844: form and preview inspected;
  no horizontal overflow, return to form preserves current values.
- Network observation: exactly four GET requests for static assets;
  no subsequent requests while entering private data or previewing.
  Cookies, localStorage, sessionStorage and IndexedDB remain empty.
- Reload clears company, invoice number and line values. Reprinting
  retains the manually entered number within the same tab.
- Local logo upload/removal and invalid image error tested.
- Invalid numeric input blocks printing; zero price is supported.
- Text injection is rendered as text, without creating external images.
- Already loaded form continues calculating/printing with network offline.
- `ccc index` and semantic search succeeded after allowing ccc to write
  its daemon log outside the workspace. Index is ignored by Git.

No GitHub push, Pages settings, DNS changes, physical printer test or
real mobile OS print-dialog test was performed. Workflow includes unit
and Chromium browser checks before publishing static files.
