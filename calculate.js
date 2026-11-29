/* Money rules ported from mygarage/store/invoice.go, using exact decimals. */
(() => {
  'use strict';

  function decimal(raw, places, label) {
    const value = String(raw).trim().replace(',', '.');
    const pattern = new RegExp(`^\\d+(?:\\.\\d{1,${places}})?$`);
    if (!pattern.test(value)) {
      throw new Error(`${label}: укажите число, до ${places} знаков после запятой.`);
    }

    const [whole, part = ''] = value.split('.');
    const scaled = BigInt(whole + part.padEnd(places, '0'));
    if (scaled > 100000000000n) {
      throw new Error(`${label}: слишком большое значение.`);
    }

    return scaled;
  }

  function round(value, divisor) {
    return (value + divisor / 2n) / divisor;
  }

  function line(item) {
    const quantity = decimal(item.quantity, 3, 'Количество');
    const price = decimal(item.price, 2, 'Цена');
    const rate = decimal(item.vat, 2, 'VAT');
    const discount = decimal(item.discount || '0', 2, 'Скидка');
    if (quantity === 0n) {
      throw new Error('Количество должно быть больше нуля.');
    }
    if (rate > 10000n) {
      throw new Error('VAT должен быть от 0 до 100%.');
    }
    if (discount > 10000n) {
      throw new Error('Скидка должна быть от 0 до 100%.');
    }

    const discounted = quantity * price * (10000n - discount);

    return { net: round(discounted, 10000000n), rate, discount };
  }

  function calculate(items) {
    const lines = items.map(line);
    const groups = new Map();
    let subtotal = 0n;
    for (const item of lines) {
      subtotal += item.net;
      groups.set(item.rate, (groups.get(item.rate) || 0n) + item.net);
    }

    const taxes = [...groups].map(([rate, net]) => ({
      rate, net, tax: round(net * rate, 10000n),
    }));
    const vat = taxes.reduce((sum, item) => sum + item.tax, 0n);

    return { lines, subtotal, taxes, vat, total: subtotal + vat };
  }

  function money(cents) {
    return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
  }

  globalThis.InvoiceMath = Object.freeze({ calculate, line, money });
})();
