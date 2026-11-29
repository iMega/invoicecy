(() => {
  'use strict';

  const form = document.querySelector('#invoice-form');
  const lines = document.querySelector('#lines');
  const error = document.querySelector('#error');
  const invoice = document.querySelector('#invoice');
  const { calculate, line, money } = globalThis.InvoiceMath;
  let logo = '';
  let logoRead = 0;
  const companyKey = 'invoicecy.company.v1';
  const companyFields = [
    'companyName', 'companyAddress', 'companyPhone', 'companyEmail',
    'companyVAT', 'companyTax', 'speciality', 'technician', 'registry',
  ];
  const companyStatus = document.querySelector('#company-status');
  let companyBlocked = false;

  const today = new Date();
  today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
  form.elements.date.value = today.toISOString().slice(0, 10);

  function escape(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;',
      '"': '&quot;', "'": '&#39;',
    })[char]);
  }

  function showError(message = '') {
    error.textContent = message;
    error.hidden = !message;
  }

  function companyMessage(message, failed = false) {
    companyStatus.textContent = message;
    companyStatus.className = failed ? 'error' : 'hint';
    companyStatus.setAttribute('role', failed ? 'alert' : 'status');
  }

  function restoreCompany() {
    let raw;
    try {
      raw = localStorage.getItem(companyKey);
    } catch {
      companyBlocked = true;
      companyMessage(
        'Браузер запретил доступ к сохранённым реквизитам. ' +
        'Форму можно заполнить и распечатать без сохранения.', true,
      );

      return;
    }
    if (raw === null) return;

    try {
      const saved = JSON.parse(raw);
      if (saved?.version !== 1 || !saved.fields) throw new Error();

      for (const name of companyFields) {
        const value = saved.fields[name];
        const limit = form.elements[name].maxLength;
        if (typeof value !== 'string') throw new Error();
        if (value.length > limit) throw new Error();
      }
      if (typeof saved.logo !== 'string') throw new Error();
      if (saved.logo.length > 2800000) throw new Error();

      const image = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
      if (saved.logo && !image.test(saved.logo)) throw new Error();

      for (const name of companyFields) {
        form.elements[name].value = saved.fields[name];
      }
      logo = saved.logo;
      document.querySelector('#remove-logo').hidden = !logo;
      companyMessage('Сохранённые реквизиты компании загружены.');
    } catch {
      companyBlocked = true;
      companyMessage(
        'Не удалось прочитать сохранённые реквизиты. Они не изменены. ' +
        'Чтобы начать сохранение заново, удалите сохранённые реквизиты.',
        true,
      );
    }
  }

  function saveCompany() {
    if (companyBlocked) return;

    const fields = {};
    for (const name of companyFields) {
      fields[name] = form.elements[name].value;
    }

    try {
      const saved = JSON.stringify({ version: 1, fields, logo });
      localStorage.setItem(companyKey, saved);
      companyMessage('Реквизиты компании сохранены в этом браузере.');
    } catch {
      companyMessage(
        'Не удалось сохранить изменения компании. ' +
        'Проверьте доступ к хранилищу и свободное место ' +
        'или выберите логотип меньшего размера. ' +
        'Предыдущее сохранение не изменено; печать доступна.', true,
      );
    }
  }

  function forgetCompany() {
    const confirmed = window.confirm(
      'Удалить сохранённые реквизиты компании и логотип из этого браузера?',
    );
    if (!confirmed) return;

    try {
      localStorage.removeItem(companyKey);
    } catch {
      companyMessage('Не удалось удалить сохранённые реквизиты.', true);

      return;
    }

    companyBlocked = false;
    for (const name of companyFields) form.elements[name].value = '';
    logoRead++;
    logo = '';
    document.querySelector('#logo-file').value = '';
    document.querySelector('#remove-logo').hidden = true;
    companyMessage('Сохранённые реквизиты и логотип удалены.');
    refresh();
  }

  function read() {
    const data = Object.fromEntries(new FormData(form));
    data.lines = [...lines.children].map(row => {
      const item = {};
      row.querySelectorAll('[data-field]').forEach(input => {
        item[input.dataset.field] = input.value.trim();
      });

      return item;
    });

    return data;
  }

  function refresh() {
    const data = read();
    let valid = true;
    for (const [index, row] of [...lines.children].entries()) {
      row.querySelector('.line-index').textContent = index + 1;
      row.querySelector('.remove-line').disabled = lines.children.length === 1;
      row.querySelectorAll('input').forEach(input => input.setCustomValidity(''));
      try {
        const item = line(data.lines[index]);
        row.querySelector('output').textContent = `${money(item.net)} €`;
      } catch (err) {
        valid = false;
        row.querySelector('output').textContent = '—';
        // Find the invalid numeric field without hiding native required errors.
        for (const input of row.querySelectorAll('input')) {
          const candidate = {
            quantity: '1', price: '0', vat: '0', discount: '0',
          };
          candidate[input.dataset.field] = input.value;
          try {
            line(candidate);
          } catch (fieldError) {
            input.setCustomValidity(fieldError.message);
          }
        }
      }
    }

    if (!valid) {
      document.querySelector('#form-totals').textContent =
        'Заполните количество, цену и VAT для расчёта.';
      invoice.innerHTML = render(data, null);

      return;
    }

    const totals = calculate(data.lines);
    document.querySelector('#form-totals').innerHTML =
      `<div><span>Без VAT</span><span>${money(totals.subtotal)} €</span></div>` +
      `<div><span>VAT</span><span>${money(totals.vat)} €</span></div>` +
      `<div class="grand-total"><span>Итого</span><span>${money(totals.total)} €</span></div>`;
    invoice.innerHTML = render(data, totals);
  }

  function render(data, totals) {
    const text = key => escape(data[key] || '');
    const payments = {
      cash: 'ΤΟΙΣ ΜΕΤΡΗΤΟΙΣ / CASH',
      credit: 'ΕΠΙ ΠΙΣΤΩΣΕΙ / ON CREDIT',
      bank: 'BANK TRANSFER', card: 'CARD',
    };
    const date = text('date').split('-').reverse().join('.');
    const rows = data.lines.map((item, index) => {
      const net = totals ? money(totals.lines[index].net) : '—';
      const [euro, cent = '—'] = net.split('.');
      let description = escape(item.name);
      if (totals && totals.lines[index].discount > 0n) {
        description += ` — ${escape(item.price)} €`;
        description += ` − ${escape(item.discount)}%`;
      }

      return `<tr>
        <td class="numeric">${escape(item.quantity)}</td>
        <td class="description">${description}</td>
        <td class="numeric">${escape(item.price)}</td>
        <td class="numeric">${escape(item.vat)}</td>
        <td class="numeric">${euro}</td><td class="numeric">${cent}</td>
      </tr>`;
    }).join('');
    const taxRows = totals ? totals.taxes.map(item =>
      totalRow(`Φ.Π.Α. / VAT ${money(item.rate)}% €`, item.tax)
    ).join('') : '';

    return `<header class="invoice-header">
      <div class="company">
        ${logo ? `<img class="company-logo" src="${escape(logo)}" alt="Логотип">` : ''}
        <div class="company-name">${text('companyName') || 'YOUR BUSINESS'}</div>
        <div class="speciality">${text('speciality')}</div>
        <div class="multiline">${text('companyAddress')}</div>
        <div>${text('companyPhone')}</div><div>${text('companyEmail')}</div>
      </div>
      <div class="document">
        <h2>ΤΙΜΟΛΟΓΙΟ<br>INVOICE</h2>
        <div>ΦΠΑ / VAT: ${text('companyVAT')}</div>
        <div>ΑΦΤ / Tax ID: ${text('companyTax')}</div>
        <div class="invoice-number">Nº ${text('number') || '—'}</div>
      </div>
    </header>
    <section class="invoice-meta">
      <div class="meta-row"><span>ΗΜΕΡΟΜΗΝΙΑ / DATE</span><strong>${date}</strong></div>
      <div class="meta-row"><span>ΠΕΛΑΤΗΣ / CUSTOMER</span><strong>${text('customer')}</strong></div>
      ${data.customerAddress ? `<div class="meta-row"><span>ADDRESS</span><div class="multiline">${text('customerAddress')}</div></div>` : ''}
      ${data.customerTax ? `<div class="meta-row"><span>VAT / TAX ID</span><div>${text('customerTax')}</div></div>` : ''}
      ${data.plate ? `<div class="meta-row"><span>VEHICLE</span><div>${text('plate')}</div></div>` : ''}
      ${data.mileage ? `<div class="meta-row"><span>ΕΝΔΕΙΞΗ / MILEAGE</span><div>${text('mileage')}</div></div>` : ''}
      <div class="payment-caption">${payments[data.payment]}</div>
    </section>
    <table class="invoice-table">
      <colgroup><col class="col-qty"><col><col class="col-rate">
        <col class="col-tax"><col class="col-euro"><col class="col-cent"></colgroup>
      <thead><tr><th>ΠΟΣΟΤΗΣ<br>QTY</th><th>ΠΕΡΙΓΡΑΦΗ / DESCRIPTION</th>
        <th>@ €</th><th>VAT %</th><th>€</th><th>CENT</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <section class="invoice-bottom">
      <table class="invoice-totals"><tbody>
        ${totalRow('ΣΥΝΟΛΟ / SUB TOTAL €', totals?.subtotal)}
        ${taxRows}
        ${totalRow('ΟΛΙΚΟΝ / GRAND TOTAL €', totals?.total, true)}
      </tbody></table>
      ${data.notes ? `<div class="invoice-notes multiline">${text('notes')}</div>` : ''}
      <div class="signatures">
        <div>${text('technician')}<br>${text('registry')}<br>
          <span>Ο ΥΠΕΥΘΥΝΟΣ<br>THE RESPONSIBLE</span></div>
        <div><span>ΠΕΛΑΤΗΣ ή ΠΑΡΑΛΗΠΤΗΣ<br>CUSTOMER / RECEIVER</span></div>
      </div>
    </section>`;
  }

  function totalRow(label, cents, grand = false) {
    const value = cents === undefined ? '—' : money(cents);

    return `<tr${grand ? ' class="grand-total"' : ''}>
      <th scope="row">${label}</th><td>${value}</td></tr>`;
  }

  function addLine() {
    const row = document.querySelector('#line-template').content.cloneNode(true);
    lines.append(row);
    refresh();
  }

  function validate() {
    refresh();
    showError();
    const valid = form.checkValidity();
    if (!valid) {
      document.body.classList.remove('preview-mode');
      document.querySelector('#back-button').hidden = true;
      showError('Проверьте обязательные поля и числовые значения.');
      form.reportValidity();
    }

    return valid;
  }

  async function print() {
    if (!validate()) return;

    try {
      const image = invoice.querySelector('img');
      if (image) await image.decode();
      window.print();
    } catch {
      showError('Не удалось подготовить логотип. Уберите его или выберите другой файл.');
    }
  }

  form.addEventListener('input', event => {
    showError();
    refresh();
    if (companyFields.includes(event.target.name)) saveCompany();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    print();
  });
  document.querySelector('#add-line').addEventListener('click', () => {
    addLine();
    lines.lastElementChild.querySelector('textarea').focus();
  });
  lines.addEventListener('click', event => {
    const button = event.target.closest('.remove-line');
    if (!button || lines.children.length === 1) return;

    button.closest('.line-editor').remove();
    refresh();
  });
  document.querySelector('#preview-button').addEventListener('click', () => {
    refresh();
    document.body.classList.add('preview-mode');
    document.querySelector('#back-button').hidden = false;
    window.scrollTo(0, 0);
  });
  document.querySelector('#back-button').addEventListener('click', () => {
    document.body.classList.remove('preview-mode');
    document.querySelector('#back-button').hidden = true;
  });
  document.querySelector('#print-button').addEventListener('click', print);
  document.querySelector('#forget-company')
    .addEventListener('click', forgetCompany);

  document.querySelector('#logo-file').addEventListener('change', async event => {
    const file = event.target.files[0];
    const revision = ++logoRead;
    if (!file) return;

    const supported = ['image/png', 'image/jpeg', 'image/webp'];
    if (!supported.includes(file.type) || file.size > 2 * 1024 * 1024) {
      event.target.value = '';
      showError('Логотип: выберите PNG, JPEG или WebP размером до 2 МБ.');

      return;
    }

    try {
      const url = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const image = new Image();
      image.src = url;
      await image.decode();
      if (revision !== logoRead) {
        return;
      }

      logo = url;
      document.querySelector('#remove-logo').hidden = false;
      showError();
      refresh();
      saveCompany();
    } catch {
      if (revision !== logoRead) return;

      event.target.value = '';
      showError('Не удалось прочитать изображение. Выберите другой логотип.');
    }
  });
  document.querySelector('#remove-logo').addEventListener('click', () => {
    logoRead++;
    logo = '';
    document.querySelector('#logo-file').value = '';
    document.querySelector('#remove-logo').hidden = true;
    refresh();
    saveCompany();
  });

  // A browser back/forward cache must not restore another completed form.
  window.addEventListener('pageshow', event => {
    if (event.persisted) window.location.reload();
  });
  restoreCompany();
  addLine();
})();
