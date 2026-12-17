(() => {
  'use strict';

  const STORAGE_KEY = 'adj_cost_records_v1';
  const ROOT_ID = 'acr-root';
  const OVERLAY_ID = 'acr-overlay';
  const TOAST_ID = 'acr-toast';
  const MONTHS = 'Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec';
  const EXPIRY_RE = new RegExp('^\\d{1,2}\\s(?:' + MONTHS + ')$');
  const EXPIRY_FUT_RE = new RegExp('^\\d{1,2}\\s(?:' + MONTHS + ')\\sFUT$');

  // ---- module-level state ----
  let injected = false;
  let lastUrl = location.href;
  let selectedType = 'Compulsory';

  // ---- storage ----
  function loadRecords(cb) {
    try {
      chrome.storage.local.get([STORAGE_KEY], res => cb((res && res[STORAGE_KEY]) || {}));
    } catch (e) { cb({}); }
  }
  function saveRecords(obj, cb) {
    try {
      chrome.storage.local.set({ [STORAGE_KEY]: obj }, () => { if (cb) cb(); });
    } catch (e) { if (cb) cb(); }
  }
  function addRecord(expiry, cost, type, cb) {
    loadRecords(all => {
      if (!Array.isArray(all[expiry])) all[expiry] = [];
      all[expiry].push({
        id: Date.now(),
        datetime: new Date().toISOString(),
        cost: cost,
        type: type
      });
      saveRecords(all, cb);
    });
  }
  function deleteRecord(expiry, id, cb) {
    loadRecords(all => {
      const arr = (all[expiry] || []).filter(r => r.id !== id);
      if (arr.length) all[expiry] = arr; else delete all[expiry];
      saveRecords(all, cb);
    });
  }
  function renameExpiry(oldKey, newKey, cb) {
    loadRecords(all => {
      const moving = all[oldKey] || [];
      // Merge when target already exists
      all[newKey] = (all[newKey] || []).concat(moving);
      delete all[oldKey];
      saveRecords(all, cb);
    });
  }

  // ---- formatting ----
  function formatCost(n) {
    const abs = Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    return (n < 0 ? '-' : '') + '\u20B9' + abs;
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function formatDateTime(iso) {
    const d = new Date(iso);
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // ---- expiry detection ----
  const MONTH_NAMES = MONTHS.split('|');
  const EXPIRY_ANY_RE = new RegExp('(?:^|[^0-9A-Za-z])(\\d{1,2})[\\s-]?(' + MONTHS + ')(?![a-z])', 'gi');
  function detectAllExpiries() {
    const counts = {};
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!parent) continue;
      const tag = parent.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'OPTION') continue;
      if (parent.closest('#' + ROOT_ID) || parent.closest('#' + OVERLAY_ID)) continue;
      const text = node.textContent;
      if (text.length > 200) continue;
      EXPIRY_ANY_RE.lastIndex = 0;
      let m;
      while ((m = EXPIRY_ANY_RE.exec(text))) {
        const day = parseInt(m[1], 10);
        if (day < 1 || day > 31) continue;
        const mon = m[2][0].toUpperCase() + m[2].slice(1).toLowerCase();
        const key = day + ' ' + mon;
        counts[key] = (counts[key] || 0) + 1;
      }
    }
    return Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  }

  // ---- Greeks anchor ----
  function findGreeksAnchor() {
    const four = ['Delta', 'Theta', 'Gamma', 'Vega'];
    const leaves = [...document.querySelectorAll('p, span, h1, h2, h3, h4, h5, h6')]
      .filter(el => el.children.length === 0 && el.textContent.trim() === 'Greeks');
    for (const leaf of leaves) {
      let n = leaf.parentElement;
      while (n && n !== document.body) {
        const txt = n.textContent;
        if (four.every(w => txt.includes(w))) return n;
        n = n.parentElement;
      }
    }
    const five = ['Delta', 'Theta', 'Gamma', 'Vega', 'Decay'];
    let best = null, bestLen = Infinity;
    document.querySelectorAll('div, section').forEach(el => {
      if (el.id === ROOT_ID || el.id === OVERLAY_ID) return;
      const txt = el.textContent;
      if (!five.every(w => txt.includes(w))) return;
      const len = el.innerHTML.length;
      if (len < bestLen) { best = el; bestLen = len; }
    });
    return best;
  }

  // ---- UI ----
  const PLUS_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>';

  function buildUI(anchor) {
    const root = document.createElement('div');
    root.id = ROOT_ID;
    root.innerHTML =
      '<button type="button" class="acr-record-btn" id="acr-open">' + PLUS_SVG + 'Record Adjustment</button>' +
      '<div class="acr-history" id="acr-history">' +
        '<div class="acr-head">' +
          '<span class="acr-head-title">Adjustment History</span>' +
          '<span class="acr-head-right">' +
            '<select class="acr-select" id="acr-hist-expiry"></select>' +
            '<button type="button" class="acr-rename" id="acr-rename">Rename</button>' +
          '</span>' +
        '</div>' +
        '<div class="acr-summary" id="acr-summary"></div>' +
        '<div id="acr-table-wrap"></div>' +
      '</div>';
    anchor.appendChild(root);

    if (!document.getElementById(OVERLAY_ID)) {
      const ov = document.createElement('div');
      ov.id = OVERLAY_ID;
      ov.innerHTML =
        '<div class="acr-card">' +
          '<h3>Record Adjustment</h3>' +
          '<div class="acr-field"><label for="acr-expiry">Expiry</label><select class="acr-select" id="acr-expiry"></select>' +
            '<input class="acr-input" id="acr-expiry-manual" type="text" placeholder="e.g. 26 Dec" autocomplete="off" style="display:none;margin-top:6px"></div>' +
          '<div class="acr-field"><label for="acr-cost">Cost</label>' +
            '<input class="acr-input" id="acr-cost" type="text" inputmode="decimal" placeholder="e.g. -1500 or 2000" autocomplete="off">' +
            '<div class="acr-error" id="acr-error"></div></div>' +
          '<div class="acr-field"><label>Type</label><div class="acr-toggle">' +
            '<div class="acr-pill-opt" data-type="Compulsory">Compulsory</div>' +
            '<div class="acr-pill-opt" data-type="Optional">Optional</div></div></div>' +
          '<div class="acr-actions"><button type="button" class="acr-btn" id="acr-cancel">Cancel</button>' +
            '<button type="button" class="acr-btn acr-primary" id="acr-save">Save</button></div>' +
        '</div>';
      document.body.appendChild(ov);
    }
    wireEvents();
    refreshTable(null);
  }

  function setType(t) {
    selectedType = t;
    document.querySelectorAll('#' + OVERLAY_ID + ' .acr-pill-opt').forEach(p => {
      p.classList.remove('acr-sel-compulsory', 'acr-sel-optional');
      if (p.dataset.type === t) p.classList.add(t === 'Compulsory' ? 'acr-sel-compulsory' : 'acr-sel-optional');
    });
  }

  function showError(msg) {
    const e = document.getElementById('acr-error');
    if (!e) return;
    e.textContent = msg || '';
    e.classList.toggle('acr-show', !!msg);
  }

  function openModal() {
    const sel = document.getElementById('acr-expiry');
    const list = detectAllExpiries();
    sel.innerHTML = list.map(x => '<option value="' + esc(x) + '">' + esc(x) + '</option>').join('') +
      '<option value="__manual__">Other (type manually)</option>';
    const man = document.getElementById('acr-expiry-manual');
    man.value = '';
    man.style.display = list.length ? 'none' : 'block';
    if (!list.length) sel.value = '__manual__';
    const cost = document.getElementById('acr-cost');
    cost.value = '';
    showError('');
    setType('Compulsory');
    document.getElementById(OVERLAY_ID).classList.add('acr-open');
    setTimeout(() => cost.focus(), 50);
  }
  function closeModal() {
    const ov = document.getElementById(OVERLAY_ID);
    if (ov) ov.classList.remove('acr-open');
  }

  function handleSave() {
    let expiry = document.getElementById('acr-expiry').value;
    if (expiry === '__manual__') {
      const m = document.getElementById('acr-expiry-manual').value.trim().replace(/\s+/g, ' ');
      expiry = m;
    }
    const raw = document.getElementById('acr-cost').value.trim().replace(/,/g, '');
    if (!expiry) { showError('Enter an expiry, e.g. 26 Dec'); return; }
    if (raw === '' || !/^[-+]?\d*\.?\d+$/.test(raw)) { showError('Enter a valid number, e.g. -1500 or 2000'); return; }
    const cost = parseFloat(raw);
    addRecord(expiry, cost, selectedType, () => {
      closeModal();
      refreshTable(expiry);
      showToast('Adjustment recorded for ' + expiry);
    });
  }

  function handleDelete(expiry, id) {
    deleteRecord(expiry, id, () => {
      refreshTable(expiry);
      showToast('Adjustment deleted');
    });
  }

  function handleRename() {
    const sel = document.getElementById('acr-hist-expiry');
    const oldKey = sel && sel.value;
    if (!oldKey) return;
    const input = window.prompt('Rename expiry "' + oldKey + '" to:', oldKey);
    if (input === null) return;
    const newKey = input.trim();
    if (!newKey || newKey === oldKey) return;
    renameExpiry(oldKey, newKey, () => {
      refreshTable(newKey);
      showToast('Renamed ' + oldKey + ' to ' + newKey);
    });
  }

  function refreshTable(preferExpiry) {
    loadRecords(all => {
      const hist = document.getElementById('acr-history');
      if (!hist) return;
      const keys = Object.keys(all).filter(k => Array.isArray(all[k]) && all[k].length);
      if (!keys.length) { hist.classList.remove('acr-show'); return; }
      hist.classList.add('acr-show');

      const sel = document.getElementById('acr-hist-expiry');
      const current = preferExpiry || sel.value;
      sel.innerHTML = keys.map(k => '<option value="' + esc(k) + '">' + esc(k) + '</option>').join('');
      sel.value = keys.includes(current) ? current : keys[0];
      renderTable(all, sel.value);
    });
  }

  function renderTable(all, expiry) {
    const rows = (all[expiry] || []).slice().sort((a, b) => b.id - a.id); // newest first
    const total = rows.reduce((s, r) => s + (Number(r.cost) || 0), 0);
    document.getElementById('acr-summary').innerHTML =
      '<span class="acr-gray-pill">Total: ' + formatCost(total) + '</span>' +
      '<span class="acr-gray-pill">' + rows.length + ' adjustment' + (rows.length === 1 ? '' : 's') + '</span>';

    const wrap = document.getElementById('acr-table-wrap');
    if (!rows.length) { wrap.innerHTML = '<div class="acr-empty">No adjustments recorded</div>'; return; }
    let html = '<table class="acr-table"><thead><tr><th>#</th><th>Date &amp; Time</th><th class="acr-num">Cost</th><th>Type</th><th></th></tr></thead><tbody>';
    rows.forEach((r, idx) => {
      const n = rows.length - idx;
      const cls = r.cost < 0 ? 'acr-neg' : 'acr-pos';
      const comp = r.type === 'Compulsory';
      html += '<tr><td>' + n + '</td><td>' + formatDateTime(r.datetime) + '</td>' +
        '<td class="acr-num ' + cls + '">' + formatCost(r.cost) + '</td>' +
        '<td><span class="acr-badge ' + (comp ? 'acr-comp' : 'acr-opt') + '">' + esc(r.type) + '</span></td>' +
        '<td><button type="button" class="acr-del" data-id="' + r.id + '" title="Delete">\u00D7</button></td></tr>';
    });
    wrap.innerHTML = html + '</tbody></table>';
    wrap.querySelectorAll('.acr-del').forEach(b =>
      b.addEventListener('click', () => handleDelete(expiry, Number(b.dataset.id))));
  }

  function showToast(msg) {
    let t = document.getElementById(TOAST_ID);
    if (!t) {
      t = document.createElement('div');
      t.id = TOAST_ID;
      document.body.appendChild(t);
    }
    t.textContent = msg;
    void t.offsetWidth;
    t.classList.add('acr-toast-show');
    setTimeout(() => {
      const el = document.getElementById(TOAST_ID);
      if (el) el.classList.remove('acr-toast-show');
    }, 2500);
  }

  function wireEvents() {
    document.getElementById('acr-open').addEventListener('click', openModal);
    document.getElementById('acr-rename').addEventListener('click', handleRename);
    document.getElementById('acr-hist-expiry').addEventListener('change', e => {
      loadRecords(all => renderTable(all, e.target.value));
    });
    const ov = document.getElementById(OVERLAY_ID);
    if (ov.dataset.wired) return;
    ov.dataset.wired = '1';
    document.getElementById('acr-expiry').addEventListener('change', e => {
      const man = document.getElementById('acr-expiry-manual');
      man.style.display = e.target.value === '__manual__' ? 'block' : 'none';
      if (e.target.value === '__manual__') man.focus();
    });
    ov.addEventListener('click', e => { if (e.target === ov) closeModal(); });
    document.getElementById('acr-cancel').addEventListener('click', closeModal);
    document.getElementById('acr-save').addEventListener('click', handleSave);
    ov.querySelectorAll('.acr-pill-opt').forEach(p =>
      p.addEventListener('click', () => setType(p.dataset.type)));
    document.getElementById('acr-cost').addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); handleSave(); }
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && ov.classList.contains('acr-open')) closeModal();
    });
  }

  // ---- injection ----
  function tryInject() {
    if (document.getElementById(ROOT_ID)) { injected = true; return; }
    injected = false;
    const anchor = findGreeksAnchor();
    if (!anchor) return;
    buildUI(anchor);
    injected = true;
  }

  const observer = new MutationObserver(() => {
    if (injected && document.getElementById(ROOT_ID)) return;
    if (injected) injected = false;
    tryInject();
  });
  observer.observe(document.body, { childList: true, subtree: true });

  setInterval(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      injected = false;
      setTimeout(tryInject, 800);
    }
  }, 500);

  tryInject();
})();
