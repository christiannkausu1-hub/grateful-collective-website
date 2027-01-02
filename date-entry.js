/* Full-date text entry with an optional native calendar. The original date
   input remains the source of truth for existing forms and calculations. */
(function () {
  'use strict';
  function parseDateEntry(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    let year, month, day;
    let match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text) || /^(\d{4})(\d{2})(\d{2})$/.exec(text);
    if (match) [, year, month, day] = match;
    else {
      match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
      if (!match) return null;
      [, day, month, year] = match;
    }
    const iso = year + '-' + month + '-' + day;
    if (Number(year) < 1) return null;
    const date = new Date(iso + 'T00:00:00Z');
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { parseDateEntry };
  if (typeof document === 'undefined') return;
  const enhanced = new WeakSet();
  const valueDescriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  function enhance(input) {
    if (enhanced.has(input) || input.type !== 'date' || input.readOnly) return;
    enhanced.add(input);
    const wrap = document.createElement('span');
    wrap.className = 'gc-date-entry';
    input.before(wrap);
    wrap.append(input);
    input.classList.add('gc-date-native');
    input.tabIndex = -1;
    const text = document.createElement('input');
    text.type = 'text';
    text.className = 'gc-date-text';
    text.placeholder = 'YYYY-MM-DD';
    text.autocomplete = 'off';
    text.spellcheck = false;
    text.setAttribute('aria-label', input.getAttribute('aria-label') || input.labels?.[0]?.textContent?.trim() || 'Date');
    text.title = 'Enter YYYY-MM-DD or DD/MM/YYYY';
    const calendar = document.createElement('button');
    calendar.type = 'button';
    calendar.className = 'gc-date-calendar';
    calendar.setAttribute('aria-label', 'Open calendar');
    calendar.title = 'Open calendar';
    calendar.textContent = '▦';
    wrap.append(text, calendar);
    let writing = false;
    function sync() {
      if (writing) return;
      text.value = valueDescriptor.get.call(input);
      text.setCustomValidity('');
      input.setCustomValidity('');
      text.required = input.required;
      text.disabled = calendar.disabled = input.disabled;
    }
    // Existing pages assign date values directly, including on form resets.
    Object.defineProperty(input, 'value', {
      configurable: true,
      get() { return valueDescriptor.get.call(this); },
      set(value) { valueDescriptor.set.call(this, value); sync(); }
    });
    function commit(final) {
      const parsed = parseDateEntry(text.value);
      const message = parsed === null ? 'Enter a valid date as YYYY-MM-DD or DD/MM/YYYY.' : '';
      text.setCustomValidity(message);
      input.setCustomValidity(message);
      writing = true;
      try {
        valueDescriptor.set.call(input, parsed || '');
        if (!message && input.value && !input.validity.valid) text.setCustomValidity(input.validationMessage);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        if (final) input.dispatchEvent(new Event('change', { bubbles: true }));
      } finally { writing = false; }
      if (final && parsed !== null) text.value = parsed;
    }
    text.addEventListener('input', () => commit(false));
    text.addEventListener('change', () => commit(true));
    text.addEventListener('blur', () => {
      if (parseDateEntry(text.value) !== null) text.value = input.value;
    });
    text.addEventListener('contextmenu', event => event.preventDefault());
    input.addEventListener('input', sync);
    input.addEventListener('change', sync);
    input.addEventListener('focus', () => {
      if (!wrap.classList.contains('gc-date-fallback')) text.focus();
    });
    input.addEventListener('invalid', event => {
      event.preventDefault();
      text.focus();
      text.reportValidity();
    });
    calendar.addEventListener('click', () => {
      if (typeof input.showPicker === 'function') {
        try { input.showPicker(); return; } catch (_) {}
      }
      // Reveal the native control on browsers without showPicker().
      wrap.classList.add('gc-date-fallback');
      input.tabIndex = 0;
      input.focus();
    });
    // In fallback mode allow native focus and restore text after editing.
    input.addEventListener('blur', () => {
      wrap.classList.remove('gc-date-fallback');
      input.tabIndex = -1;
      sync();
    });
    input.form?.addEventListener('reset', () => setTimeout(sync, 0));
    new MutationObserver(sync).observe(input, { attributes: true, attributeFilter: ['required', 'disabled', 'min', 'max', 'value'] });
    sync();
  }
  function scan(root) {
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.matches?.('input[type="date"]')) enhance(root);
    root.querySelectorAll?.('input[type="date"]').forEach(enhance);
  }
  function start() {
    const style = document.createElement('style');
    style.textContent = `
      .gc-date-entry{display:inline-flex;position:relative;align-items:stretch;width:100%;min-width:0;vertical-align:middle}
      .gc-date-entry>.gc-date-text{width:100%;min-width:0;padding-right:40px;-webkit-touch-callout:none}
      .gc-date-entry>.gc-date-native{position:absolute!important;right:0;top:0;width:36px!important;height:100%!important;opacity:0;pointer-events:none;padding:0!important}
      .gc-date-entry>.gc-date-calendar{position:absolute;right:3px;top:3px;bottom:3px;width:32px;padding:0;border:0;border-radius:6px;background:transparent;color:inherit;font-size:20px;line-height:1}
      .gc-date-entry>.gc-date-calendar:hover{background:#64748b22}
      .gc-date-entry.gc-date-fallback>.gc-date-native{position:static!important;width:100%!important;opacity:1;pointer-events:auto;padding:8px!important}
      .gc-date-fallback>.gc-date-text,.gc-date-fallback>.gc-date-calendar{display:none}
    `;
    document.head.append(style);
    scan(document);
    new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) scan(node);
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
