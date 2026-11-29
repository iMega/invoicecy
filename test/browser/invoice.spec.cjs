const { test, expect } = require('@playwright/test');

async function fillInvoice(page) {
  await page.goto('/');
  await page.locator('[name="companyName"]').fill('Andreas Services');
  await page.locator('[name="companyAddress"]').fill('12 Makariou\nNicosia');
  await page.locator('[name="companyVAT"]').fill('CY12345678X');
  await page.locator('[name="number"]').fill('INV-0042');
  await page.locator('[name="customer"]').fill('Maria Customer');
  await page.locator('[data-field="name"]').fill('Maintenance service');
  await page.locator('[data-field="quantity"]').fill('2');
  await page.locator('[data-field="price"]').fill('12.34');
}

async function pdfText(buffer) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({ data: new Uint8Array(buffer) });
  const pdf = await task.promise;
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const content = await page.getTextContent();
    pages.push(content.items.map(item => item.str).join(' '));
  }
  await task.destroy();

  return pages;
}

test('fill, calculate, preview, print and reprint keep the manual number',
  async ({ page }) => {
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await fillInvoice(page);
    await expect(page.locator('#form-totals')).toContainText('29.37');
    // 2 × 12.34 = 24.68; VAT = 4.69.
    await page.evaluate(() => {
      window.prints = 0;
      window.print = () => window.prints++;
    });
    await page.getByRole('button', { name: 'Предпросмотр', exact: true }).click();
    await expect(page.locator('.editor')).toBeHidden();
    await expect(page.locator('.invoice-number')).toHaveText('Nº INV-0042');
    await page.locator('#print-button').click();
    await page.locator('#print-button').click();
    expect(await page.evaluate(() => window.prints)).toBe(2);
    await expect(page.locator('.invoice-number')).toHaveText('Nº INV-0042');
    await page.locator('#back-button').click();
    await expect(page.locator('[name="customer"]')).toHaveValue('Maria Customer');
    expect(errors).toEqual([]);
  });

test('short A4 PDF has one page, data and totals, without controls',
  async ({ page }, info) => {
    await fillInvoice(page);
    const buffer = await page.pdf({
      path: info.outputPath('short.pdf'), preferCSSPageSize: true,
    });
    const pages = await pdfText(buffer);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toContain('Andreas Services'.toUpperCase());
    expect(pages[0]).toContain('INV-0042');
    expect(pages[0]).toContain('Maria Customer');
    expect(pages[0]).toContain('Maintenance service');
    expect(pages[0]).toContain('29.37');
    expect(pages[0]).not.toContain('Ваш бизнес');
    await page.emulateMedia({ media: 'print' });
    await page.screenshot({ path: info.outputPath('short-print.png'), fullPage: true });
  });

test('multi-page PDF prints all 80 items, repeated headings and final total',
  async ({ page }, info) => {
    await fillInvoice(page);
    for (let i = 2; i <= 80; i++) {
      await page.locator('#add-line').click();
      const row = page.locator('.line-editor').last();
      await row.locator('[data-field="name"]').fill(`Service item ${String(i).padStart(3, '0')}`);
      await row.locator('[data-field="price"]').fill('10');
    }
    const buffer = await page.pdf({
      path: info.outputPath('long.pdf'), preferCSSPageSize: true,
    });
    const pages = await pdfText(buffer);
    expect(pages.length).toBeGreaterThan(1);
    const all = pages.join('\n');
    for (let i = 2; i <= 80; i++) {
      expect(all).toContain(`Service item ${String(i).padStart(3, '0')}`);
    }
    const itemPages = pages.filter(text => text.includes('Service item'));
    for (const text of itemPages) expect(text).toContain('DESCRIPTION');
    expect(pages.at(-1)).toContain('969.47');
    expect(all).not.toContain('Добавить позицию');
  });

test('phone layout fits, preview returns to editable form',
  async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await fillInvoice(page);
    expect(await page.evaluate(() =>
      document.documentElement.scrollWidth <= window.innerWidth
    )).toBe(true);
    await page.screenshot({ path: info.outputPath('phone-form.png'), fullPage: true });
    await page.locator('#preview-button').click();
    await expect(page.locator('#invoice')).toBeVisible();
    expect(await page.evaluate(() =>
      document.documentElement.scrollWidth <= window.innerWidth
    )).toBe(true);
    await page.screenshot({ path: info.outputPath('phone-preview.png'), fullPage: true });
    await page.locator('#back-button').click();
    await expect(page.locator('[name="companyName"]')).toHaveValue('Andreas Services');
  });

test('only company is stored locally; reload clears invoice without requests',
  async ({ page, context }) => {
    const requests = [];
    page.on('request', req => requests.push({
      method: req.method(), url: req.url(), body: req.postData(),
    }));
    await fillInvoice(page);
    await page.locator('[name="notes"]').fill('PRIVATE SENTINEL 1742');
    await page.locator('#preview-button').click();
    await page.locator('#back-button').click();
    expect(requests).toHaveLength(4);
    expect(requests.every(req => req.method === 'GET' && req.body === null)).toBe(true);
    expect(requests.every(req => req.url.startsWith('http://127.0.0.1:8080/'))).toBe(true);
    expect(JSON.stringify(requests)).not.toContain('SENTINEL');
    expect(await context.cookies()).toEqual([]);
    expect(await page.evaluate(async () => ({
      local: Object.keys(localStorage),
      session: sessionStorage.length,
      dbs: await indexedDB.databases(),
    }))).toEqual({
      local: ['invoicecy.company.v1'], session: 0, dbs: [],
    });
    const saved = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('invoicecy.company.v1'))
    );
    expect(saved.fields.companyName).toBe('Andreas Services');
    expect(Object.keys(saved.fields)).toHaveLength(9);
    expect(JSON.stringify(saved)).not.toMatch(/SENTINEL|Maria|INV-0042/);
    await page.reload();
    await expect(page.locator('[name="companyName"]'))
      .toHaveValue('Andreas Services');
    await expect(page.locator('[name="customer"]')).toHaveValue('');
    await expect(page.locator('[name="number"]')).toHaveValue('');
    await expect(page.locator('[data-field="price"]')).toHaveValue('');
  });

test('invalid numbers prevent printing, zero price works, last line cannot be removed',
  async ({ page }) => {
    await fillInvoice(page);
    await page.evaluate(() => { window.print = () => { window.printed = true; }; });
    await page.locator('[data-field="quantity"]').fill('0');
    await page.locator('#print-button').click();
    expect(await page.evaluate(() => window.printed)).toBeUndefined();
    await expect(page.locator('#error')).toBeVisible();
    await page.locator('[data-field="quantity"]').fill('1');
    await page.locator('[data-field="price"]').fill('0');
    await page.locator('#print-button').click();
    expect(await page.evaluate(() => window.printed)).toBe(true);
    await expect(page.locator('.remove-line')).toBeDisabled();
    await page.locator('#add-line').click();
    await page.locator('.remove-line').last().click();
    await expect(page.locator('.line-editor')).toHaveCount(1);
  });

test('user text is escaped in the document', async ({ page }) => {
  await fillInvoice(page);
  const value = '<img src="https://example.com/leak" onerror="alert(1)">';
  await page.locator('[name="customer"]').fill(value);
  await expect(page.locator('#invoice')).toContainText(value);
  await expect(page.locator('#invoice img')).toHaveCount(0);
});

test('logo is local, printed and removed; invalid file reports error',
  async ({ page }) => {
    await fillInvoice(page);
    const logo = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ioAAAAASUVORK5CYII=',
      'base64',
    );
    await page.locator('#logo-file').setInputFiles({
      name: 'logo.png', mimeType: 'image/png', buffer: logo,
    });
    await expect(page.locator('.company-logo')).toBeVisible();
    await expect(page.locator('.company-logo'))
      .toHaveAttribute('src', /^data:image\/png;base64,/);
    await page.reload();
    await expect(page.locator('.company-logo')).toBeVisible();
    await page.locator('#remove-logo').click();
    await expect(page.locator('.company-logo')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.company-logo')).toHaveCount(0);
    await page.locator('#logo-file').setInputFiles({
      name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('not a png'),
    });
    await expect(page.locator('#error')).toContainText('Не удалось прочитать');
    await expect(page.locator('[name="companyName"]'))
      .toHaveValue('Andreas Services');
  });

test('all company fields survive reopening, including edits and clearing',
  async ({ page, context }) => {
    await fillInvoice(page);
    await page.getByText('Специалист и вид деятельности', { exact: true })
      .click();
    const fields = {
      companyName: 'New Business', companyAddress: 'Limassol\nCyprus',
      companyPhone: '+357 12345678', companyEmail: 'hello@example.com',
      companyVAT: 'VAT123', companyTax: 'TAX456',
      speciality: 'Repairs', technician: 'Andreas', registry: 'REG789',
    };
    for (const [name, value] of Object.entries(fields)) {
      await page.locator(`[name="${name}"]`).fill(value);
    }
    const reopened = await context.newPage();
    await reopened.goto('/');
    for (const [name, value] of Object.entries(fields)) {
      await expect(reopened.locator(`[name="${name}"]`)).toHaveValue(value);
    }
    await expect(reopened.locator('#invoice')).toContainText('New Business');
    await expect(reopened.locator('[name="customer"]')).toHaveValue('');
    await reopened.locator('[name="companyPhone"]').fill('');
    await reopened.reload();
    await expect(reopened.locator('[name="companyPhone"]')).toHaveValue('');
    await expect(reopened.locator('[name="companyTax"]')).toHaveValue('TAX456');
  });

test('forget company removes only its own saved profile and keeps invoice',
  async ({ page }) => {
    await fillInvoice(page);
    await page.evaluate(() => localStorage.setItem('unrelated', 'keep'));
    page.on('dialog', dialog => dialog.accept());
    await page.locator('#forget-company').click();
    await expect(page.locator('[name="companyName"]')).toHaveValue('');
    await expect(page.locator('[name="customer"]'))
      .toHaveValue('Maria Customer');
    expect(await page.evaluate(() =>
      localStorage.getItem('invoicecy.company.v1')
    )).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem('unrelated')))
      .toBe('keep');
    await page.reload();
    await expect(page.locator('[name="companyName"]')).toHaveValue('');
  });

test('damaged saved profile is reported and preserved until explicit reset',
  async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() =>
      localStorage.setItem('invoicecy.company.v1', '{broken')
    );
    await page.reload();
    await expect(page.locator('#company-status'))
      .toContainText('Не удалось прочитать');
    await page.locator('[name="companyName"]').fill('Unsaved name');
    expect(await page.evaluate(() =>
      localStorage.getItem('invoicecy.company.v1')
    )).toBe('{broken');
    page.on('dialog', dialog => dialog.accept());
    await page.locator('#forget-company').click();
    await page.locator('[name="companyName"]').fill('Saved again');
    await page.reload();
    await expect(page.locator('[name="companyName"]'))
      .toHaveValue('Saved again');
  });

test('quota failure preserves previous profile and allows printing changes',
  async ({ page }) => {
    await fillInvoice(page);
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('Full', 'QuotaExceededError');
      };
      window.print = () => { window.printed = true; };
    });
    await page.locator('[name="companyName"]').fill('Changed business');
    await page.locator('[name="customer"]').fill('Other client');
    await expect(page.locator('#company-status'))
      .toContainText('Не удалось сохранить');
    await page.locator('#print-button').click();
    expect(await page.evaluate(() => window.printed)).toBe(true);
    await page.reload();
    await expect(page.locator('[name="companyName"]'))
      .toHaveValue('Andreas Services');
  });

test('unavailable localStorage shows error without breaking the form',
  async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      Storage.prototype.getItem = () => {
        throw new DOMException('Blocked', 'SecurityError');
      };
    });
    await fillInvoice(page);
    await expect(page.locator('#company-status'))
      .toContainText('Браузер запретил доступ');
    await expect(page.locator('#form-totals')).toContainText('29.37');
    expect(errors).toEqual([]);
  });

test('already loaded form still fills and prints with the network offline',
  async ({ page, context }) => {
    await fillInvoice(page);
    await context.setOffline(true);
    await page.locator('[data-field="price"]').fill('20');
    await expect(page.locator('#form-totals')).toContainText('47.60');
    await page.evaluate(() => { window.print = () => { window.printed = true; }; });
    await page.locator('#print-button').click();
    expect(await page.evaluate(() => window.printed)).toBe(true);
  });

test('discount sits beside full price and appears in description and PDF',
  async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await fillInvoice(page);
    await page.locator('[data-field="name"]').fill('Бампер');
    await page.locator('[data-field="quantity"]').fill('1');
    await page.locator('[data-field="price"]').fill('100');
    await page.locator('[data-field="discount"]').fill('10');
    await expect(page.locator('.line-result output')).toHaveText('90.00 €');
    await expect(page.locator('#form-totals')).toContainText('107.10');
    const price = await page.locator('[data-field="price"]').boundingBox();
    const discount = await page.locator('[data-field="discount"]')
      .boundingBox();
    expect(discount.y).toBe(price.y);
    expect(discount.x).toBeGreaterThan(price.x);
    await expect(page.locator('#invoice .description'))
      .toHaveText('Бампер — 100 € − 10%');
    const cells = page.locator('.invoice-table tbody tr td');
    await expect(cells.nth(2)).toHaveText('100');
    await expect(cells.nth(4)).toHaveText('90');
    await expect(cells.nth(5)).toHaveText('00');
    const buffer = await page.pdf({
      path: info.outputPath('discount.pdf'), preferCSSPageSize: true,
    });
    const pages = await pdfText(buffer);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toContain('Бампер — 100 € − 10%');
    expect(pages[0]).toContain('107.10');
    await page.locator('#preview-button').click();
    await page.screenshot({
      path: info.outputPath('discount-preview.png'), fullPage: true,
    });
  });

test('discount accepts 0–100%, optional blank, and blocks invalid printing',
  async ({ page }) => {
    await fillInvoice(page);
    await page.evaluate(() => {
      window.prints = 0;
      window.print = () => window.prints++;
    });
    const discount = page.locator('[data-field="discount"]');
    for (const value of ['-1', '100.01', '10.001']) {
      await discount.fill(value);
      await page.locator('#print-button').click();
      expect(await page.evaluate(() => window.prints)).toBe(0);
      await expect(page.locator('#error')).toBeVisible();
    }
    await discount.fill('100');
    await expect(page.locator('.line-result output')).toHaveText('0.00 €');
    await expect(page.locator('#form-totals')).toContainText('0.00');
    await page.locator('#print-button').click();
    expect(await page.evaluate(() => window.prints)).toBe(1);
    await discount.fill('');
    await expect(page.locator('#invoice .description'))
      .toHaveText('Maintenance service');
    await expect(page.locator('.line-result output')).toHaveText('24.68 €');
    await page.locator('#print-button').click();
    expect(await page.evaluate(() => window.prints)).toBe(2);
  });
