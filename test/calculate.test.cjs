const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../calculate.js');
const { calculate, line, money } = globalThis.InvoiceMath;

test('EUR decimals and 19% VAT match mygarage semantics', () => {
  const result = calculate([
    { quantity: '2', price: '12.34', vat: '19' },
    { quantity: '1', price: '0.10', vat: '19' },
  ]);
  assert.equal(result.subtotal, 2478n);
  assert.equal(result.vat, 471n);
  assert.equal(result.total, 2949n);
  assert.equal(money(result.total), '29.49');
});

test('round fractional quantity half up before summing lines', () => {
  const result = calculate([
    { quantity: '0.5', price: '0.01', vat: '0' },
    { quantity: '0,5', price: '0,01', vat: '0' },
  ]);
  assert.equal(result.subtotal, 2n);
  assert.equal(result.total, 2n);
});

test('VAT rounds once per rate subtotal, not per item', () => {
  const result = calculate(Array.from({ length: 3 }, () => ({
    quantity: '1', price: '0.01', vat: '19',
  })));
  assert.equal(result.vat, 1n);
  assert.equal(result.total, 4n);
});

test('VAT half cent rounds up', () => {
  const result = calculate([
    { quantity: '1', price: '0.05', vat: '10' },
  ]);
  assert.equal(result.vat, 1n);
});

test('mixed decimal rates and zero VAT form separate tax subtotals', () => {
  const result = calculate([
    { quantity: '1', price: '100', vat: '19' },
    { quantity: '1', price: '100', vat: '5.5' },
    { quantity: '2.125', price: '8', vat: '0' },
  ]);
  assert.equal(result.subtotal, 21700n);
  assert.equal(result.vat, 2450n);
  assert.equal(result.taxes.length, 3);
  assert.equal(result.total, 24150n);
});

test('zero price and empty list are valid', () => {
  assert.equal(line({ quantity: '1', price: '0', vat: '0' }).net, 0n);
  assert.equal(calculate([]).total, 0n);
  assert.equal(money(0n), '0.00');
});

test('large exact multiplication does not lose precision', () => {
  const result = line({
    quantity: '100000000', price: '1000000000', vat: '100',
  });
  assert.equal(result.net, 10000000000000000000n);
});

test('reject invalid, negative, overprecise and excessive input', () => {
  const invalid = [
    ['quantity', '0'], ['quantity', '-1'], ['quantity', '1.0001'],
    ['quantity', '1e3'], ['quantity', 'NaN'], ['quantity', ''],
    ['price', '12.345'], ['price', '-0.01'], ['price', '1.2.3'],
    ['price', 'Infinity'], ['price', '1000000001'],
    ['vat', '100.01'], ['vat', '-1'], ['vat', '19.001'],
    ['discount', '100.01'], ['discount', '-1'],
    ['discount', '10.001'], ['discount', '1e1'],
    ['discount', '10%'], ['discount', 'NaN'],
  ];
  for (const [key, value] of invalid) {
    const item = { quantity: '1', price: '1', vat: '19', [key]: value };
    assert.throws(() => line(item), Error, `${key}=${value}`);
  }
});

test('many invoice lines are included without the original 14-line limit', () => {
  const result = calculate(Array.from({ length: 100 }, () => ({
    quantity: '1', price: '10', vat: '19',
  })));
  assert.equal(result.lines.length, 100);
  assert.equal(result.total, 119000n);
});

test('percentage discount reduces line net and the VAT base', () => {
  const result = calculate([
    { quantity: '2', price: '100', discount: '10', vat: '19' },
  ]);
  assert.equal(result.lines[0].net, 18000n);
  assert.equal(result.subtotal, 18000n);
  assert.equal(result.vat, 3420n);
  assert.equal(result.total, 21420n);
});

test('fractional quantity and discount round once at the line total', () => {
  const result = calculate([
    { quantity: '3', price: '0.01', discount: '50', vat: '0' },
    { quantity: '1.5', price: '10.99', discount: '12,5', vat: '19' },
  ]);
  assert.equal(result.lines[0].net, 2n);
  assert.equal(result.lines[1].net, 1442n);
  assert.equal(result.vat, 274n);
  assert.equal(result.total, 1718n);
});

test('zero, empty and missing discounts keep full price; 100% yields zero',
  () => {
    for (const discount of ['0', '', undefined, '100']) {
      const result = calculate([
        { quantity: '1', price: '100', discount, vat: '19' },
      ]);
      assert.equal(result.total, discount === '100' ? 0n : 11900n);
    }
  });

test('discounted lines and full-price lines keep separate VAT groups', () => {
  const result = calculate([
    { quantity: '1', price: '100', discount: '10', vat: '19' },
    { quantity: '1', price: '100', discount: '5.5', vat: '5' },
    { quantity: '1', price: '100', vat: '0' },
  ]);
  assert.equal(result.subtotal, 28450n);
  assert.equal(result.vat, 2183n);
  assert.equal(result.total, 30633n);
});
