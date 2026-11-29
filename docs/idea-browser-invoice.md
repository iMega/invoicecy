# Browser invoice MVP

## Initial scope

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

## Company persistence — 2026-11-28

Follow-up request: remember recurring company details in localStorage.
Only the company is persisted; invoice data remains in memory.

- Use the versioned key `invoicecy.company.v1` with an explicit allowlist:
  name, address, phone, email, VAT/Tax ID, speciality, technician, registry.
- Store the validated PNG/JPEG/WebP logo as a data URL in the same record.
  The existing 2 MiB upload limit remains; quota errors are reported.
- Save immediately on company input and logo changes. Restore before
  initial document rendering. Empty company values are saved too.
- Do not persist the client, invoice number, date, payment, vehicle,
  mileage, notes or line items. No new network requests or dependencies.
- Separate persistent storage status from form validation errors so normal
  edits and printing cannot hide an unsuccessful save.
- Preserve previous storage on quota errors. If saved data is unreadable,
  block automatic overwriting until the user explicitly removes it.
- Allow removal of the company profile with confirmation, without
  touching other localStorage keys or the current invoice fields.
- Update privacy copy and README to match actual storage behavior.

Validation: `PLAYWRIGHT_CHANNEL=chrome npm run test:browser` — 14/14
passed. Covers company-only persistence, reload and a new tab,
edits/empty fields, logo persistence/removal, profile deletion, damaged
JSON, quota errors, unavailable localStorage and existing print flows.
`node --check app.js` and `git diff --check` passed.

The first browser run had two resource-load failures
(`ERR_SOCKET_NOT_CONNECTED`) against the local Python server with five
workers; reduced browser workers to two and all tests passed.

## Line discounts — 2026-11-29

- Add an optional percentage discount beside the full unit price.
  Quantity/VAT occupy the first row; full price/discount share the next
  row, including on narrow phone screens.
- Accept 0–100% with up to two decimal places and comma/dot separators.
  An empty or omitted discount means zero. Invalid values block printing.
- Compute quantity × full price × (100% − discount), then round once
  to cents using BigInt. VAT uses discounted subtotals.
- Preserve the full price in the @ column. Put the discounted line net
  in the euro/cent amount columns and the live form amount.
- For a nonzero discount append ` — 100 € − 10%` to the description
  using the entered full price and discount; preserve text escaping.
- Invoice discounts are not saved with company details.

Validation: `npm test` — 13/13 passed; browser tests — 16/16 passed.
Includes fractional-quantity rounding, 0/100% and blank discounts,
comma decimals, invalid input, mixed VAT, mobile field adjacency,
discounted amount cells and the exact description in an actual A4 PDF.
Existing multi-page print and company persistence tests also pass.
`node --check app.js` and `git diff --check` passed.
