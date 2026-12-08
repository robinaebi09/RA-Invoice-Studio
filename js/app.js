/* RA Rechnungen – App-Logik */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const KEY = 'ra-rechnungen-v1';
  const MOBILE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
  const FS = 'showDirectoryPicker' in window;

  /* ------------------------------------------------------------ State */
  const DEFAULT_SENDER = {
    dj: { firma: 'Robin Aebi', signatur: 'Robin', ahv: '', strasse: '', plzOrt: '', telefon: '', email: '', iban: '', bank: 'UBS Switzerland AG', twint: '', frist: 30, qrName: '', qrStreet: '', qrNr: '', qrPlz: '', qrOrt: '' },
    prod: { firma: 'Robin Aebi Productions', inhaber: 'Robin Aebi', uid: '', bic: 'UBSWCHZH80A', signatur: 'Robin Aebi\nRobin Aebi Productions', strasse: '', plzOrt: '', telefon: '', email: '', iban: '', bank: 'UBS Switzerland AG', frist: 14, qrName: 'Robin Aebi Productions', qrStreet: '', qrNr: '', qrPlz: '', qrOrt: '' },
  };
  let S = load();
  function load() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { }
    s.settings = s.settings || {};
    for (const co of ['dj', 'prod']) s.settings[co] = syncQR(co, Object.assign({}, DEFAULT_SENDER[co], s.settings[co] || {}));
    s.clients = s.clients || []; s.counters = s.counters || { dj: {}, prod: {} };
    s.history = s.history || []; s.history.forEach(h => { h.id = h.id || Math.random().toString(36).slice(2, 10); }); s.ui = s.ui || { co: 'dj' }; s.items = s.items || {};
    return s;
  }
  /* QR-Adressfelder automatisch aus Strasse / PLZ Ort ableiten – nur eine Adresse pro Firma pflegen. */
  function syncQR(co, x) {
    const st = String(x.strasse || '').trim().match(/^(.*?)\s+(\d+\s*[a-zA-Z]?(?:\s*[-\/]\s*\d+[a-zA-Z]?)?)$/);
    const po = String(x.plzOrt || '').trim().match(/^(?:CH-)?(\d{4})\s+(.+)$/i);
    if (x.strasse) { x.qrStreet = st ? st[1] : x.strasse.trim(); x.qrNr = st ? st[2] : ''; }
    if (po) { x.qrPlz = po[1]; x.qrOrt = po[2]; }
    if (co === 'prod') x.qrName = x.firma || x.qrName;
    else if (!x.qrName) x.qrName = x.firma;
    return x;
  }
  const save = () => localStorage.setItem(KEY, JSON.stringify(S));
  const configured = co => !!(S.settings[co].iban && S.settings[co].strasse && S.settings[co].plzOrt);

  /* ------------------------------------------------------------ Helpers */
  const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const num = v => { const n = parseFloat(String(v ?? '').replace(/[’'\s]/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
  const iso = d => d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '';
  const parseISO = s => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const ymd = d => iso(d).replace(/-/g, '');
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const safeName = s => String(s || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  const uid = () => Math.random().toString(36).slice(2, 10);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let toastT;
  function toast(msg, ms = 3200) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms); }

  /* ------------------------------------------------------------ IndexedDB (Ordner-Handles) */
  const idb = (() => {
    let dbp;
    const db = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('ra-rechnungen', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
    const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('kv', mode); const r = fn(t.objectStore('kv')); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
    return { get: k => tx('readonly', s => s.get(k)), set: (k, v) => tx('readwrite', s => s.put(v, k)) };
  })();
  const handles = { dj: null, prod: null };

  async function perm(h, ask) {
    if (!h) return false;
    const o = { mode: 'readwrite' };
    if ((await h.queryPermission(o)) === 'granted') return true;
    if (!ask) return false;
    return (await h.requestPermission(o)) === 'granted';
  }
  async function child(dir, name, create) {
    try { return await dir.getDirectoryHandle(name, { create: !!create }); } catch (e) { return null; }
  }
  async function hasFile(dir, name) { try { await dir.getFileHandle(name); return true; } catch (e) { return false; } }
  async function* entries(dir) { for await (const e of dir.values()) yield e; }

  async function djBase() {
    const h = handles.dj; if (!h) return null;
    if (h.name === 'RA_DJ Finanzen') return h;
    return (await child(h, 'RA_DJ Finanzen')) || h;
  }

  /* ------------------------------------------------------------ 3D Logo */
  function initLogo() {
    const stage = $('#logoStage'), box = $('#logo3d');
    const N = MOBILE ? 8 : 14;
    for (let i = N; i >= 0; i--) {
      const img = new Image(); img.src = 'assets/logo-white.png'; img.alt = ''; img.className = i ? 'depth' : 'front';
      img.style.transform = `translateZ(${-i * 1.15}px)`;
      if (i) img.style.filter = `brightness(${0.18 + 0.5 * (1 - i / N)})`;
      stage.insertBefore(img, stage.firstChild);
    }
    let tx = 0, ty = 0, px = 0, py = 0, active = false, t0 = performance.now();
    const set = (x, y) => { tx = x; ty = y; };
    box.addEventListener('pointermove', e => { const r = box.getBoundingClientRect(); active = true; set(((e.clientY - r.top) / r.height - .5) * -34, ((e.clientX - r.left) / r.width - .5) * 46); });
    box.addEventListener('pointerleave', () => { active = false; });
    window.addEventListener('deviceorientation', e => { if (e.gamma == null) return; active = true; set(Math.max(-20, Math.min(20, (e.beta - 45) * .5)), Math.max(-28, Math.min(28, e.gamma * .9))); }, { passive: true });
    stage.style.transition = 'none';
    const loop = t => {
      const k = (t - t0) / 1000;
      const ix = active ? tx : Math.sin(k * .7) * 9;
      const iy = active ? ty : Math.sin(k * .45) * 22;
      px += (ix - px) * .07; py += (iy - py) * .07;
      stage.style.transform = `rotateX(${px.toFixed(2)}deg) rotateY(${py.toFixed(2)}deg) translateZ(0)`;
      requestAnimationFrame(loop);
    };
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) requestAnimationFrame(loop);
  }

  /* ------------------------------------------------------------ Karten-Effekte */
  function initFx() {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .08 });
    $$('.reveal').forEach((el, i) => { el.style.transitionDelay = (i * 70) + 'ms'; io.observe(el); setTimeout(() => el.style.transitionDelay = '', 1200); });
    if (!MOBILE) document.addEventListener('pointermove', e => {
      const c = e.target.closest && e.target.closest('.card'); if (!c) return;
      const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      c.style.setProperty('--mx', (x * 100) + '%'); c.style.setProperty('--my', (y * 100) + '%');
      c.style.setProperty('--tx', ((.5 - y) * 2.2) + 'deg'); c.style.setProperty('--ty', ((x - .5) * 2.2) + 'deg');
    });
    document.addEventListener('pointerout', e => { const c = e.target.closest && e.target.closest('.card'); if (c && !c.contains(e.relatedTarget)) { c.style.setProperty('--tx', '0deg'); c.style.setProperty('--ty', '0deg'); } });
    document.addEventListener('pointerdown', e => {
      const b = e.target.closest('.cta, .btn'); if (!b) return;
      const r = b.getBoundingClientRect(), s = Math.max(r.width, r.height), sp = document.createElement('span');
      sp.className = 'ripple'; sp.style.cssText = `width:${s}px;height:${s}px;left:${e.clientX - r.left - s / 2}px;top:${e.clientY - r.top - s / 2}px`;
      if (getComputedStyle(b).position === 'static') b.style.position = 'relative';
      b.style.overflow = 'hidden'; b.appendChild(sp); setTimeout(() => sp.remove(), 900);
    });
  }

  /* ------------------------------------------------------------ Tabs */
  let co = S.ui.co || 'dj';
  function setCo(next, first) {
    setTimeout(() => renderBadge && renderBadge(), 0);
    co = next; S.ui.co = co; save();
    document.body.dataset.co = co;
    $$('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.co === co));
    $$('.co-dj').forEach(el => el.hidden = co !== 'dj' || (el.id === 'gigsCard' && !gigs.length && !gigsNeedPerm));
    $$('.co-prod').forEach(el => el.hidden = co !== 'prod');
    $('#clientTitle').textContent = co === 'dj' ? 'Veranstalter' : 'Kunde';
    $('#metaNum').textContent = co === 'dj' ? '3' : '4';
    $('#resultCard').hidden = true; $('#mailCard').hidden = true;
    if (!first) { clearClient(); }
    resetForm();
    if (co === 'prod' && !$('#items').children.length) addItem();
    welcomeCheck();
  }

  /* ------------------------------------------------------------ Kunden */
  let current = null; // gewählter Kunde (Objekt aus S.clients) oder null
  const CF = ['name', 'zusatz', 'strasse', 'plzOrt', 'land', 'extra', 'email', 'kontakt', 'kurz'];
  function clientFromForm() { const c = {}; CF.forEach(k => c[k] = $('#c_' + k).value.trim()); return c; }
  function fillClient(c) {
    current = c;
    CF.forEach(k => { $('#c_' + k).value = (c && c[k]) || ''; });
    if (c && (c.zusatz || c.extra)) $('#moreFields').hidden = false;
    if (!c) return;
    // Vorausschauend: letzte Werte dieses Kunden
    if (co === 'dj') {
      if (!$('#d_event').value && c.lastEvent) $('#d_event').value = c.lastEvent;
      if (!$('#d_gage').value && c.lastGage) $('#d_gage').value = c.lastGage;
    } else {
      if (!$('#p_projekt').value && c.lastProjekt) $('#p_projekt').value = c.lastProjekt;
      const items = readItems();
      if (c.lastItems && c.lastItems.length && !items.some(i => i.leistung)) { $('#items').innerHTML = ''; c.lastItems.forEach(addItem); }
    }
    if (c.tone) tone = c.tone;
    updateAll();
  }
  function clearClient() { current = null; CF.forEach(k => $('#c_' + k).value = ''); $('#moreFields').hidden = true; }

  function matches(q) {
    const n = norm(q);
    const list = S.clients.map(c => {
      const hay = norm([c.name, c.kurz, c.zusatz, c.plzOrt, (c.suche || []).join(' ')].join(' '));
      let score = 0;
      if (!n) score = 1; else if (norm(c.name).startsWith(n)) score = 4; else if (hay.split(' ').some(w => w.startsWith(n))) score = 3; else if (hay.includes(n)) score = 2;
      if ((c.co || []).includes(co)) score += .5;
      return { c, score };
    }).filter(x => x.score > (n ? .5 : 0));
    list.sort((a, b) => b.score - a.score || (b.c.used || 0) - (a.c.used || 0));
    return list.slice(0, 8).map(x => x.c);
  }
  function initCombo() {
    const input = $('#c_name'), list = $('#comboList');
    let idx = -1, opts = [];
    const render = () => {
      const q = input.value.trim();
      opts = matches(q);
      const exact = opts.some(c => norm(c.name) === norm(q));
      list.innerHTML = opts.map((c, i) => `<button type="button" data-i="${i}" class="${i === idx ? 'active' : ''}"><span class="av">${esc((c.kurz || c.name).slice(0, 2).toUpperCase())}</span><span><span class="t">${esc(c.name)}</span><span class="s">${esc([c.strasse, c.plzOrt].filter(Boolean).join(', ') || 'keine Adresse')}</span></span></button>`).join('')
        + (q && !exact ? `<button type="button" class="new" data-new="1"><span class="av">+</span><span><span class="t">„${esc(q)}“ neu anlegen</span><span class="s">Adresse unten ergänzen – wird gespeichert</span></span></button>` : '');
      list.hidden = !list.innerHTML;
    };
    input.addEventListener('focus', () => { idx = -1; render(); });
    input.addEventListener('input', () => { idx = -1; if (current && norm(current.name) !== norm(input.value)) current = null; render(); updateAll(); });
    input.addEventListener('keydown', e => {
      if (list.hidden) return;
      if (e.key === 'ArrowDown') { idx = Math.min(idx + 1, opts.length - 1); render(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { idx = Math.max(idx - 1, 0); render(); e.preventDefault(); }
      else if (e.key === 'Enter' && idx >= 0) { e.preventDefault(); choose(opts[idx]); }
      else if (e.key === 'Escape') list.hidden = true;
    });
    list.addEventListener('pointerdown', e => e.preventDefault());
    list.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.new) { list.hidden = true; current = null; $('#c_strasse').focus(); return; }
      choose(opts[+b.dataset.i]);
    });
    input.addEventListener('blur', () => setTimeout(() => list.hidden = true, 120));
    function choose(c) { list.hidden = true; fillClient(c); toast(`✓ ${c.name} übernommen`); }
  }
  function upsertClient(data) {
    let c = current && S.clients.find(x => x.id === current.id);
    if (!c) c = S.clients.find(x => norm(x.name) === norm(data.name));
    if (!c) { c = { id: uid(), co: [] }; S.clients.push(c); }
    CF.forEach(k => { if (data[k] !== undefined) c[k] = data[k]; });
    if (!c.co.includes(co)) c.co.push(co);
    c.used = Date.now(); c.count = (c.count || 0) + 1;
    current = c;
    return c;
  }

  /* ------------------------------------------------------------ Productions Positionen */
  function addItem(it = {}) {
    const wrap = $('#items'), el = document.createElement('div'); el.className = 'item';
    el.innerHTML = `<span class="pos"></span><button class="del" type="button" aria-label="Entfernen">✕</button>
      <div class="grid">
        <div class="f"><input class="i-leistung" placeholder=" " list="leistungList" autocomplete="off"><label>Leistung</label></div>
        <div class="f"><input class="i-beschrieb" placeholder=" " autocomplete="off"><label>Umfang / Beschrieb</label></div>
        <div class="f s2 m2"><input class="i-menge num" inputmode="decimal" placeholder=" " style="padding-right:14px"><label>Menge</label></div>
        <div class="f s4 m4"><input class="i-preis num" inputmode="decimal" placeholder=" "><label>Preis</label><span class="suffix">CHF</span></div>
      </div>`;
    el.querySelector('.i-leistung').value = it.leistung || '';
    el.querySelector('.i-beschrieb').value = it.beschrieb || '';
    el.querySelector('.i-menge').value = it.menge ?? 1;
    el.querySelector('.i-preis').value = it.preis ? String(it.preis) : '';
    el.querySelector('.del').onclick = () => { el.style.transition = 'all .35s'; el.style.opacity = 0; el.style.transform = 'scale(.95)'; setTimeout(() => { el.remove(); renumber(); updateAll(); }, 300); };
    el.querySelector('.i-leistung').addEventListener('change', e => {
      const known = (S.items[norm(e.target.value)]);
      if (known) {
        const b = el.querySelector('.i-beschrieb'), p = el.querySelector('.i-preis');
        if (!b.value) b.value = known.beschrieb || '';
        if (!p.value && known.preis) p.value = known.preis;
        updateAll();
      }
    });
    el.addEventListener('input', updateAll);
    wrap.appendChild(el); renumber();
  }
  function renumber() { $$('#items .item').forEach((el, i) => el.querySelector('.pos').textContent = 'POS ' + (i + 1)); }
  function readItems() {
    return $$('#items .item').map((el, i) => ({
      pos: String(i + 1),
      leistung: el.querySelector('.i-leistung').value.trim(),
      beschrieb: el.querySelector('.i-beschrieb').value.trim(),
      menge: num(el.querySelector('.i-menge').value || 1),
      preis: num(el.querySelector('.i-preis').value),
    })).filter(it => it.leistung || it.preis);
  }

  /* ------------------------------------------------------------ Form / Vorschau */
  function subtotal() { return co === 'dj' ? num($('#d_gage').value) : readItems().reduce((s, i) => s + i.menge * i.preis, 0); }
  let rabattMode = 'pct';
  const r2 = v => Math.round(v * 100) / 100;
  const pctText = p => (Math.round(p * 10) / 10).toString().replace(/\.0$/, '') + '%';
  /** Rabatt aus dem Formular: { betrag (CHF), pct, label } oder null */
  function rabatt(sub = subtotal()) {
    if ($('#rabattBox').hidden) return null;
    const v = num($('#r_rabatt').value); if (v <= 0 || sub <= 0) return null;
    const betrag = rabattMode === 'pct' ? r2(sub * Math.min(v, 100) / 100) : r2(Math.min(v, sub));
    const pct = rabattMode === 'pct' ? Math.min(v, 100) : betrag / sub * 100;
    return { betrag, pct, label: 'Rabatt ' + pctText(pct) };
  }
  function total() { const sub = subtotal(), r = rabatt(sub); return r2(sub - (r ? r.betrag : 0)); }
  function djText() {
    const d = parseISO($('#d_datum').value);
    return `Robin Aebi DJ Fee - ${$('#d_event').value.trim() || '…'}${d ? ' ' + RAPdf.dmy(d) : ''}`;
  }
  function prodTitle() {
    const p = $('#p_projekt').value.trim(), d = parseISO($('#p_datum').value);
    return [p, d && !p.includes(RAPdf.dmy(d)) ? RAPdf.dmy(d) : ''].filter(Boolean).join('  ');
  }
  function updateAll() {
    const t = total(), sub = subtotal(), rb = rabatt(sub);
    $('#rabattSuffix').textContent = rabattMode === 'pct' ? '%' : 'CHF';
    $('#sumLines').innerHTML = rb
      ? `<div><span>Zwischentotal</span><span>CHF ${RAPdf.fmt(sub)}</span></div><div class="minus"><span>${rabattMode === 'pct' ? rb.label : 'Rabatt (= ' + pctText(rb.pct) + ')'}</span><span>− CHF ${RAPdf.fmt(rb.betrag)}</span></div>`
      : (num($('#r_rabatt').value) > 0 ? '' : '<div><span>Rabatt in % oder CHF eingeben – wird sofort umgerechnet</span></div>');
    const [i, dd] = RAPdf.fmt(t).split('.');
    $('#totalVal').innerHTML = `${i}.${dd}<small>CHF</small>`;
    if (co === 'dj') $('#djPreview').textContent = djText();
    if (co === 'prod' && $('#r_datum').value && !$('#r_faellig').dataset.touched) $('#r_faellig').value = iso(addDays(parseISO($('#r_datum').value), S.settings.prod.frist || 14));
    saveHint();
  }
  async function resetForm() {
    $('#r_datum').value = iso(today());
    $('#r_faellig').dataset.touched = '';
    $('#d_event').value = ''; $('#d_datum').value = ''; $('#d_gage').value = '';
    $('#p_projekt').value = ''; $('#p_datum').value = '';
    $('#r_rabatt').value = ''; $('#rabattBox').hidden = true; $('#rabattBtn').textContent = '+ Rabatt geben';
    $('#items').innerHTML = ''; if (co === 'prod') addItem();
    $$('.chip').forEach(c => c.classList.remove('on'));
    await suggestNr();
    datalists();
    updateAll();
  }
  function datalists() {
    const ev = new Set(), pr = new Set();
    S.history.forEach(h => { if (h.company === 'dj' && h.event) ev.add(h.event); if (h.company === 'prod' && h.projekt) pr.add(h.projekt); });
    $('#eventList').innerHTML = [...ev].slice(-40).map(v => `<option value="${esc(v)}">`).join('');
    $('#projektList').innerHTML = [...pr].slice(-40).map(v => `<option value="${esc(v)}">`).join('');
    $('#leistungList').innerHTML = Object.values(S.items).map(v => `<option value="${esc(v.leistung)}">`).join('');
  }

  /* ------------------------------------------------------------ Rechnungsnummer */
  const scanned = { dj: {}, prod: {} };
  async function scanNumbers(c, year) {
    if (!FS || !handles[c] || !(await perm(handles[c], false))) return 0;
    let max = 0;
    const walk = async (dir, depth) => {
      if (!dir) return;
      for await (const e of entries(dir)) {
        if (e.kind === 'directory' && depth < 3) await walk(e, depth + 1);
        else if (e.kind === 'file' && /\.pdf$/i.test(e.name)) {
          const f = await e.getFile(); if (f.size > 4e6) continue;
          max = Math.max(max, await RAPdf.readInvoiceNumber(await f.arrayBuffer()));
        }
      }
    };
    try {
      if (c === 'dj') await walk(await child(await djBase(), `Rechnungen ${year}`), 2);
      else await walk(await prodYearDir(year, false), 0);
    } catch (e) { console.warn(e); }
    scanned[c][year] = max;
    return max;
  }
  async function suggestNr() {
    const y = parseISO($('#r_datum').value || iso(today())).getFullYear();
    const yearForNr = co === 'dj' ? (parseISO($('#d_datum').value) || today()).getFullYear() : y;
    const stored = (S.counters[co] || {})[yearForNr] || 0;
    $('#r_nr').value = Math.max(stored, scanned[co][yearForNr] || 0) + 1;
    if (scanned[co][yearForNr] === undefined) scanNumbers(co, yearForNr).then(m => { const v = Math.max(stored, m) + 1; if (+$('#r_nr').value < v && !$('#r_nr').dataset.touched) $('#r_nr').value = v; });
  }

  /* ------------------------------------------------------------ Speicherort */
  async function prodYearDir(year, create) {
    const h = handles.prod; if (!h) return null;
    if (/^2_RECHNUNGEN/i.test(h.name)) return h;
    const name = `2_RECHNUNGEN ${year}`;
    return (await child(h, name, create));
  }
  async function numberedFolder(parent, label, create) {
    const want = norm(label); let maxN = 0, found = null;
    for await (const e of entries(parent)) {
      if (e.kind !== 'directory') continue;
      const m = e.name.match(/^(\d+)_(.*)$/);
      if (m) maxN = Math.max(maxN, +m[1]);
      const base = norm(m ? m[2] : e.name);
      if (base && (base === want || (want.length > 3 && (base.startsWith(want) || want.startsWith(base))))) found = found || e;
    }
    if (found) return found;
    return create ? parent.getDirectoryHandle(`${maxN + 1}_${safeName(label).toUpperCase()}`, { create: true }) : null;
  }
  function fileNameFor(inv) {
    if (inv.company === 'dj') return `RA Invoice ${safeName(inv.client.kurz || inv.client.name.split(/\s+/).slice(0, 2).join(' '))} ${ymd(inv.gigDatum)}.pdf`;
    const p = safeName(inv.projekt || inv.client.kurz || inv.client.name).toUpperCase();
    return `${p} INVOICE_RA PRODUCTIONS ${ymd(inv.projektDatum || inv.datum)}.pdf`;
  }
  async function targetDir(inv) {
    if (inv.company === 'dj') {
      const base = await djBase(); if (!base) return null;
      return { dir: await base.getDirectoryHandle(`Rechnungen ${inv.gigDatum.getFullYear()}`, { create: true }), path: `Rechnungen ${inv.gigDatum.getFullYear()}` };
    }
    const yd = await prodYearDir(inv.datum.getFullYear(), true); if (!yd) return null;
    const c = inv.client;
    let cdir = c.prodOrdner ? await child(yd, c.prodOrdner) : null;
    if (!cdir) cdir = await numberedFolder(yd, c.kurz || c.name, true);
    c.prodOrdner = cdir.name;
    let dir = cdir, path = `${yd.name}/${cdir.name}`;
    if (c.unterordner === 'datum') { const n = RAPdf.dmy(inv.projektDatum || inv.datum); dir = await cdir.getDirectoryHandle(n, { create: true }); path += '/' + n; }
    else if (c.unterordner === 'projekt' && inv.projekt) { dir = await numberedFolder(cdir, inv.projekt, true); path += '/' + dir.name; }
    return { dir, path };
  }
  async function writeFile(dir, name, bytes) {
    let n = name, i = 2;
    while (await hasFile(dir, n)) n = name.replace(/\.pdf$/i, ` (${i++}).pdf`);
    const fh = await dir.getFileHandle(n, { create: true });
    const w = await fh.createWritable(); await w.write(bytes); await w.close();
    return n;
  }
  function saveHint() {
    const h = $('#saveHint');
    if (!FS) { h.innerHTML = MOBILE ? 'Nach dem Erstellen: <b>Speichern / Teilen → In Dateien sichern</b> und den Ordner wählen.' : 'Automatisches Speichern geht in <b>Chrome</b>. In diesem Browser wird das PDF heruntergeladen.'; return; }
    if (!handles[co]) { h.innerHTML = `Tipp: In den <b>Einstellungen</b> einmal den Ordner wählen, dann landet jede Rechnung automatisch am richtigen Ort.`; return; }
    h.innerHTML = `Wird automatisch gespeichert in <b>${co === 'dj' ? 'RA_DJ Finanzen/Rechnungen ' + ((parseISO($('#d_datum').value) || today()).getFullYear()) : handles.prod.name + '/2_RECHNUNGEN …/' + (current && current.prodOrdner || 'Kundenordner')}</b>`;
  }

  /* ------------------------------------------------------------ Gigs-Liste */
  let gigs = [], gigsNeedPerm = false;
  async function loadGigs() {
    gigs = []; gigsNeedPerm = false;
    if (!FS || !handles.dj) return renderGigs();
    if (!(await perm(handles.dj, false))) { gigsNeedPerm = true; return renderGigs(); }
    let fh; try { fh = await handles.dj.getFileHandle('RA GIGS List.xlsx'); } catch (e) { return renderGigs(); }
    try {
      if (!window.XLSX) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/xlsx.mini.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
      const wb = XLSX.read(await (await fh.getFile()).arrayBuffer(), { type: 'array', cellDates: true });
      const t = today(), from = addDays(t, -150), to = addDays(t, 2);
      const existing = await existingInvoiceDates([t.getFullYear(), t.getFullYear() - 1]);
      for (const y of [t.getFullYear(), t.getFullYear() - 1]) {
        const ws = wb.Sheets[`Bookings ${y}`]; if (!ws) continue;
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, range: 4, raw: true, defval: null });
        for (const r of rows) {
          const d = r[2]; if (!(d instanceof Date)) continue;
          const day = new Date(d.getFullYear(), d.getMonth(), d.getDate() + (d.getHours() >= 12 ? 1 : 0));
          if (day.getFullYear() !== y || day < from || day > to) continue;
          const fee = num(r[14]) > 0 ? num(r[14]) : num(r[13]);
          if (fee <= 0 || /nicht/i.test(String(r[0] || ''))) continue;
          const g = { datum: day, org: String(r[5] || '').trim(), event: String(r[6] || '').trim(), location: String(r[7] || '').trim(), fee };
          g.client = findClientForGig(g);
          // Rechnung vorhanden? Datum (±1 Tag) + Kurzname/Organisation im Dateinamen
          const keys = [g.client && (g.client.kurz || g.client.name), g.org, g.event].map(norm).filter(k => k.length > 2);
          const fileKey = n => norm(n).replace(/^ra invoice /, '').replace(/ \d{8}.*$/, '').replace(/ pdf$/, '');
          const done = [-1, 0, 1].some(k => (existing[ymd(addDays(day, k))] || []).some(n => {
            const f = fileKey(n).replace(/ /g, ''); return f.length > 2 && keys.some(key => { key = key.replace(/ /g, ''); return f.includes(key) || key.includes(f); });
          }));
          if (!done) gigs.push(g);
        }
      }
      gigs.sort((a, b) => b.datum - a.datum);
    } catch (e) { console.warn('Gigs-Liste', e); }
    renderGigs();
  }
  async function existingInvoiceDates(years) {
    const out = {}; const base = await djBase(); if (!base) return out;
    for (const y of years) {
      const dir = await child(base, `Rechnungen ${y}`); if (!dir) continue;
      for await (const e of entries(dir)) { const m = e.kind === 'file' && e.name.match(/(20\d{6})/); if (m) (out[m[1]] = out[m[1]] || []).push(e.name); }
    }
    S.history.filter(h => h.company === 'dj' && h.gigDatum).forEach(h => { const k = h.gigDatum.replace(/-/g, ''); (out[k] = out[k] || []).push(h.file || h.kurz || ''); });
    return out;
  }
  function findClientForGig(g) {
    const hay = ' ' + norm([g.org, g.event, g.location].join(' ')) + ' ', flat = hay.replace(/ /g, '');
    let best = null, bl = 0;
    for (const c of S.clients) for (const s of [...(c.suche || []), c.kurz, c.name].filter(Boolean)) {
      const n = norm(s); if (n.length < 3) continue;
      if (hay.includes(' ' + n + ' ') || (n.length > 4 && (hay.includes(n) || flat.includes(n.replace(/ /g, ''))))) { if (n.length > bl) { best = c; bl = n.length; } }
    }
    return best;
  }
  function renderGigs() {
    const card = $('#gigsCard'), box = $('#gigChips');
    card.hidden = co !== 'dj' || (!gigs.length && !gigsNeedPerm);
    if (gigsNeedPerm) { box.innerHTML = '<button class="chip" type="button" data-perm="1"><b>Gigs-Liste laden</b><span>Einmal Zugriff auf den Ordner bestätigen</span></button>'; return; }
    box.innerHTML = gigs.map((g, i) => `<button class="chip" type="button" data-i="${i}"><b>${esc(g.event || g.org)}</b><span>${RAPdf.dmy(g.datum)} · <em>CHF ${RAPdf.fmt(g.fee)}</em></span><span>${esc(g.client ? g.client.name : (g.org || g.location) + ' · Adresse fehlt')}</span></button>`).join('');
  }
  let pickedGig = null;
  function pickGig(g, el) {
    pickedGig = g;
    $$('.chip').forEach(c => c.classList.toggle('on', c === el));
    if (g.client) fillClient(g.client); else { clearClient(); $('#c_name').value = g.org || g.event; $('#c_kurz').value = g.org || ''; }
    $('#d_event').value = g.event || g.org; $('#d_datum').value = iso(g.datum); $('#d_gage').value = g.fee;
    suggestNr(); updateAll();
    if (!g.client) { $('#c_strasse').focus(); toast('Adresse ergänzen – wird danach gespeichert'); }
    else $('#createBtn').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /* ------------------------------------------------------------ Erstellen */
  let last = null; // { bytes, file, name, inv }
  async function create() {
    const btn = $('#createBtn');
    if (!configured(co)) { toast('Zuerst Absender-Daten laden (Einstellungen)'); openSettings(); return; }
    const c = clientFromForm();
    if (!c.name) { toast('Bitte Veranstalter / Kunde angeben'); $('#c_name').focus(); return; }
    const inv = { company: co, sender: S.settings[co], nr: parseInt($('#r_nr').value, 10) || 1, datum: parseISO($('#r_datum').value) || today() };
    if (co === 'dj') {
      inv.gigDatum = parseISO($('#d_datum').value); inv.event = $('#d_event').value.trim(); inv.subtotal = subtotal(); inv.rabatt = rabatt(); inv.total = total();
      if (!inv.event || !inv.gigDatum || !inv.subtotal) { toast('Event, Gig-Datum und Gage ausfüllen'); return; }
      inv.beschreibung = djText();
    } else {
      inv.items = readItems(); inv.projekt = $('#p_projekt').value.trim(); inv.projektDatum = parseISO($('#p_datum').value);
      inv.titel = prodTitle() || inv.projekt; inv.subtotal = subtotal(); inv.rabatt = rabatt(); inv.total = total();
      inv.faellig = parseISO($('#r_faellig').value) || addDays(inv.datum, inv.sender.frist || 14);
      if (!inv.projekt || !inv.items.length || !inv.total) { toast('Projekt und mindestens eine Position mit Preis ausfüllen'); return; }
    }
    // Ordner-Berechtigung direkt im Klick holen
    let canWrite = false;
    if (FS && handles[co]) { try { canWrite = await perm(handles[co], true); } catch (e) { } }

    btn.disabled = true; btn.innerHTML = '<span class="spin"></span>Rechnung wird erstellt …';
    try {
      const client = upsertClient(c);
      inv.client = client;
      const bytes = await RAPdf.buildInvoice(inv);
      const name = fileNameFor(inv);
      let savedPath = '';
      if (canWrite) {
        try { const t = await targetDir(inv); if (t) { const n = await writeFile(t.dir, name, bytes); savedPath = `${t.path}/${n}`; } }
        catch (e) { console.error(e); toast('Speichern im Ordner fehlgeschlagen – PDF wird heruntergeladen'); }
      }
      const file = new File([bytes], name, { type: 'application/pdf' });
      last = { bytes, file, name, inv, url: URL.createObjectURL(file) };
      if (!savedPath && !MOBILE) download();

      // merken
      const yNr = co === 'dj' ? inv.gigDatum.getFullYear() : inv.datum.getFullYear();
      S.counters[co] = S.counters[co] || {}; S.counters[co][yNr] = Math.max(S.counters[co][yNr] || 0, inv.nr);
      if (co === 'dj') {
        client.lastEvent = inv.event; client.lastGage = inv.total;
        if (pickedGig) { client.suche = [...new Set([...(client.suche || []), ...[pickedGig.org, pickedGig.event].map(norm).filter(x => x.length > 2)])]; pickedGig = null; }
      }
      else {
        client.lastProjekt = inv.projekt; client.lastItems = inv.items.map(({ leistung, beschrieb, menge, preis }) => ({ leistung, beschrieb, menge, preis }));
        inv.items.forEach(it => { if (it.leistung) S.items[norm(it.leistung)] = { leistung: it.leistung, beschrieb: it.beschrieb, preis: it.preis }; });
      }
      const hEntry = { id: uid(), status: 'erstellt', company: co, nr: inv.nr, datum: iso(inv.datum), gigDatum: inv.gigDatum ? iso(inv.gigDatum) : null, projektDatum: inv.projektDatum ? iso(inv.projektDatum) : null,
        faellig: iso(inv.faellig || addDays(inv.datum, inv.sender.frist || 30)), client: client.name, kurz: client.kurz, kontakt: client.kontakt || '', suche: client.suche || [],
        event: inv.event, projekt: inv.projekt, leistungen: inv.items ? inv.items.map(i => i.leistung).filter(Boolean).join(', ') : '',
        total: inv.total, rabatt: inv.rabatt ? inv.rabatt.betrag : 0, file: name, path: savedPath, ts: Date.now() };
      S.history.unshift(hEntry); last.hid = hEntry.id;
      S.history = S.history.slice(0, 200);
      save();
      showResult(savedPath); renderBadge();
      gigs = gigs.filter(g => !(g.datum && inv.gigDatum && +g.datum === +inv.gigDatum)); renderGigs();
    } catch (e) {
      console.error(e); toast('Fehler: ' + e.message, 6000);
    } finally {
      btn.disabled = false; btn.textContent = 'Rechnung erstellen';
    }
  }
  function download() {
    const a = document.createElement('a'); a.href = last.url; a.download = last.name; document.body.appendChild(a); a.click(); a.remove();
  }
  function showResult(savedPath) {
    const r = $('#resultCard');
    r.hidden = false; r.classList.remove('flash'); void r.offsetWidth; r.classList.add('flash');
    $('#resTitle').textContent = `Rechnung ${co === 'dj' ? String(last.inv.nr).padStart(3, '0') : last.inv.nr} erstellt · CHF ${RAPdf.fmt(last.inv.total)}`;
    $('#resPath').textContent = savedPath ? '✓ Gespeichert: ' + savedPath : (MOBILE ? last.name + ' – über „Speichern / Teilen“ ablegen' : '⬇︎ Heruntergeladen: ' + last.name);
    $('#openPdf').href = last.url;
    $('#paper').innerHTML = MOBILE ? `<iframe title="Vorschau" src="${last.url}#view=FitH"></iframe>` : `<iframe title="Vorschau" src="${last.url}#toolbar=0&view=FitH"></iframe>`;
    $('#paper').style.display = MOBILE ? 'none' : '';
    $('#mailCard').hidden = false; $('#finishBtn').hidden = false;
    $('#m_to').value = last.inv.client.email || '';
    $$('#toneSeg button').forEach(b => b.classList.toggle('on', b.dataset.tone === tone));
    compose();
    setTimeout(() => r.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
    $('#r_nr').dataset.touched = '';
    $('#r_nr').value = last.inv.nr + 1;
  }

  /* ------------------------------------------------------------ E-Mail */
  let tone = 'ihr';
  function compose() {
    if (!last) return;
    const inv = last.inv, c = inv.client;
    const ctx = {
      nr: co === 'dj' ? String(inv.nr).padStart(3, '0') : inv.nr, betrag: RAPdf.fmt(inv.total),
      event: inv.event, projekt: (inv.titel || inv.projekt || '').replace(/\s{2,}/g, ' '), datum: RAPdf.dmy(inv.gigDatum || inv.projektDatum || inv.datum),
      faellig: RAPdf.dmy(inv.faellig || addDays(inv.datum, inv.sender.frist || 30)), frist: inv.sender.frist || (co === 'dj' ? 30 : 14),
      rabattPct: inv.rabatt ? pctText(inv.rabatt.pct) : '', rabattChf: inv.rabatt ? RAPdf.fmt(inv.rabatt.betrag) : '',
      kontakt: (c.kontakt || '').split(/\s+/)[0], firma: (c.kurz || c.name || '').replace(/\s+(GmbH|AG|Sàrl|GbR)$/i, ''),
    };
    const m = RAMail.compose(inv.company, ctx, tone, S.settings[inv.company].signatur || S.settings[inv.company].firma);
    $('#m_subject').value = m.subject; $('#m_body').value = m.body;
    const tb = $('#m_body'); tb.style.transition = 'none'; tb.style.opacity = .2; requestAnimationFrame(() => { tb.style.transition = 'opacity .5s'; tb.style.opacity = 1; });
  }
  async function sharePdf() {
    if (!last) return;
    const to = $('#m_to').value.trim();
    rememberEmail(to);
    // Nur die Datei teilen: Mit Text zusammen lassen viele Mail-Apps (v. a. am Mac) den Anhang weg.
    // Der Mail-Text kommt in die Zwischenablage und wird im Mail eingefügt.
    if (navigator.canShare && navigator.canShare({ files: [last.file] })) {
      try { await navigator.clipboard.writeText($('#m_body').value); } catch (e) { }
      try {
        await navigator.share({ files: [last.file], title: $('#m_subject').value });
        toast('Mail-Text ist kopiert – im Mail mit ' + (MOBILE ? 'lange tippen → Einsetzen' : 'Cmd+V') + ' einfügen', 6000);
      } catch (e) { if (e.name !== 'AbortError') toast('Teilen nicht möglich: ' + e.message); }
    } else {
      download(); mailto(); toast('PDF heruntergeladen – im Mail einfach anhängen', 5000);
    }
  }
  function mailto() {
    const to = $('#m_to').value.trim(); rememberEmail(to);
    location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent($('#m_subject').value)}&body=${encodeURIComponent($('#m_body').value)}`;
  }
  function rememberEmail(to) {
    if (!last || !to) return;
    const c = S.clients.find(x => x.id === last.inv.client.id); if (c) { c.email = to; c.tone = tone; save(); }
  }

  /* ------------------------------------------------------------ Einstellungen */
  const SENDER_FIELDS = {
    dj: [['firma', 'Name auf Rechnung', 's3'], ['qrName', 'Kontoinhaber (wie bei UBS)', 's3'], ['ahv', 'AHV-Nr.', 's3'], ['strasse', 'Strasse Nr.', 's3'], ['plzOrt', 'PLZ Ort', 's3'], ['telefon', 'Telefon', 's3'], ['email', 'E-Mail', 's3'], ['twint', 'TWINT-Nr.', 's3'], ['iban', 'IBAN (Privatkonto)', 's4'], ['frist', 'Zahlungsfrist (Tage)', 's2'], ['signatur', 'Signatur im Mail', 's6']],
    prod: [['firma', 'Firma', 's3'], ['inhaber', 'Inhaber', 's3'], ['uid', 'UID', 's3'], ['strasse', 'Strasse Nr.', 's3'], ['plzOrt', 'PLZ Ort', 's3'], ['telefon', 'Telefon', 's3'], ['email', 'E-Mail', 's3'], ['iban', 'IBAN (Geschäftskonto)', 's4'], ['bic', 'BIC', 's2'], ['bank', 'Bank', 's3'], ['frist', 'Zahlungsfrist (Tage)', 's3'], ['signatur', 'Signatur im Mail', 's6']],
  };
  function renderSenderFields() {
    for (const c of ['dj', 'prod']) {
      $('#sender-' + c).innerHTML = SENDER_FIELDS[c].map(([k, l, w]) => `<div class="f ${w}">${k === 'signatur' ? `<textarea data-s="${c}.${k}" placeholder=" " rows="2" style="min-height:56px"></textarea>` : `<input data-s="${c}.${k}" placeholder=" " autocomplete="off">`}<label>${l}</label></div>`).join('');
      $$(`#sender-${c} [data-s]`).forEach(el => { el.value = S.settings[c][el.dataset.s.split('.')[1]] ?? ''; });
    }
  }
  function readSenderFields() {
    $$('[data-s]').forEach(el => { const [c, k] = el.dataset.s.split('.'); S.settings[c][k] = k === 'frist' ? (parseInt(el.value, 10) || DEFAULT_SENDER[c].frist) : el.value.trim(); });
    for (const c of ['dj', 'prod']) syncQR(c, S.settings[c]);
    save();
  }
  async function renderFolders() {
    for (const c of ['dj', 'prod']) {
      const box = $('#folder-' + c), h = handles[c];
      box.classList.remove('ok', 'wait');
      const span = box.querySelector('span:not(.dot)');
      if (!FS) { span.textContent = MOBILE ? 'Am Handy: über Teilen → In Dateien sichern' : 'Nur in Chrome / Edge möglich'; box.querySelector('button').hidden = true; continue; }
      if (!h) { span.textContent = 'nicht verbunden'; continue; }
      const ok = await perm(h, false);
      box.classList.add(ok ? 'ok' : 'wait');
      span.textContent = `📁 ${h.name}` + (ok ? ' – verbunden' : ' – Zugriff beim nächsten Erstellen bestätigen');
    }
    for (const c of ['dj', 'prod']) {
      const box = $('#xl-' + c), span = box.querySelector('span:not(.dot)');
      box.classList.remove('ok', 'wait');
      if (!FS) { span.textContent = 'Nur in Chrome am Mac'; box.querySelector('button').hidden = true; continue; }
      let h = null; try { h = await xlHandle(c, false); } catch (e) { }
      if (h) { box.classList.add('ok'); span.textContent = '📊 ' + h.fh.name + ' – verbunden'; }
      else if (XL[c] || handles[c]) { box.classList.add('wait'); span.textContent = (XL[c] ? XL[c].name : 'automatisch im Ordner') + ' – Zugriff beim nächsten Abschliessen bestätigen'; }
      else span.textContent = 'nicht verbunden';
    }
    $('#folderHint').innerHTML = FS ? 'DJ: Ordner <b>RA_ADMINISTRATIV</b> wählen (dann werden auch offene Gigs aus der Gigs-Liste angezeigt). Productions: Ordner <b>RA_PRODUCTIONS</b> in iCloud Drive wählen.' : '';
  }
  async function pickFolder(c) {
    try {
      const h = await window.showDirectoryPicker({ id: 'ra-' + c, mode: 'readwrite' });
      handles[c] = h; await idb.set('dir-' + c, h);
      if (c === 'dj' && h.name === 'RA_DJ Finanzen') toast('Tipp: RA_ADMINISTRATIV wählen, dann sehe ich auch die Gigs-Liste', 5000);
      else toast('✓ Ordner verbunden: ' + h.name);
      await renderFolders(); delete scanned[c]; scanned[c] = {};
      if (c === 'dj') loadGigs();
      suggestNr(); saveHint();
    } catch (e) { if (e.name !== 'AbortError') toast(e.message); }
  }
  function senderTab(c) {
    $$('#senderSeg button').forEach(b => b.classList.toggle('on', b.dataset.c === c));
    $('#sender-dj').hidden = c !== 'dj'; $('#sender-prod').hidden = c !== 'prod';
  }
  function openSettings() { renderSenderFields(); senderTab(co); renderFolders(); $('#settings').showModal(); }
  function exportData() {
    readSenderFields();
    const blob = new Blob([JSON.stringify({ app: 'ra-rechnungen', version: 1, exported: new Date().toISOString(), settings: S.settings, clients: S.clients, counters: S.counters, items: S.items, history: S.history.slice(0, 100) }, null, 2)], { type: 'application/json' });
    const f = new File([blob], `RA_Rechnungs-App Einstellungen ${iso(today())}.json`, { type: 'application/json' });
    if (MOBILE && navigator.canShare && navigator.canShare({ files: [f] })) return navigator.share({ files: [f] }).catch(() => { });
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click();
  }
  async function importData(file) {
    try {
      const d = JSON.parse(await file.text());
      if (d.settings) for (const c of ['dj', 'prod']) S.settings[c] = syncQR(c, Object.assign({}, DEFAULT_SENDER[c], S.settings[c], d.settings[c] || {}));
      if (d.clients) for (const c of d.clients) {
        const ex = S.clients.find(x => norm(x.name) === norm(c.name));
        if (ex) Object.assign(ex, c, { id: ex.id, used: Math.max(ex.used || 0, c.used || 0) }); else S.clients.push(Object.assign({ id: uid(), co: [] }, c));
      }
      if (d.counters) for (const c of ['dj', 'prod']) for (const [y, n] of Object.entries(d.counters[c] || {})) { S.counters[c][y] = Math.max(S.counters[c][y] || 0, n); }
      if (d.items) Object.assign(S.items, d.items);
      if (d.history) { const seen = new Set(S.history.map(h => h.company + h.nr + h.datum)); d.history.forEach(h => { if (!seen.has(h.company + h.nr + h.datum)) S.history.push(h); }); }
      save(); toast(`✓ Importiert: ${S.clients.length} Adressen`);
      if ($('#settings').open) renderSenderFields();
      welcomeCheck(); resetForm();
    } catch (e) { toast('Datei konnte nicht gelesen werden: ' + e.message, 5000); }
  }
  function welcomeCheck() {
    const need = !configured('dj') && !configured('prod');
    $('#welcome').hidden = !need; $('#main').style.display = need ? 'none' : '';
  }
  /* ------------------------------------------------------------ Buchhaltung (Excel) */
  const XL = { dj: null, prod: null }; // explizit gewählte Excel-Dateien
  const XL_LABEL = { dj: 'Gigs-Liste', prod: 'Buchhaltung' };
  const sim = (a, b) => { a = norm(a).replace(/ /g, ''); b = norm(b).replace(/ /g, ''); return a.length > 2 && b.length > 2 && (a.includes(b) || b.includes(a)); };
  const nrText = h => h.company === 'dj' ? String(h.nr).padStart(3, '0') : String(h.nr);

  async function xlHandle(c, ask) {
    let fh = XL[c], dir = null;
    if (!fh && FS && handles[c] && (await perm(handles[c], ask))) {
      const root = handles[c];
      if (c === 'dj') { try { fh = await root.getFileHandle('RA GIGS List.xlsx'); dir = root; } catch (e) { } }
      else for await (const e of entries(root)) if (e.kind === 'file' && /buchhaltung.*\.xlsx$/i.test(e.name) && !e.name.startsWith('~$')) { fh = e; dir = root; break; }
    }
    if (!fh) return null;
    if (!(await perm(fh, ask))) return null;
    return { fh, dir };
  }
  async function xlOpen(c, ask) {
    const h = await xlHandle(c, ask); if (!h) return null;
    const f = await h.fh.getFile();
    return { ...h, name: f.name, book: RAExcel.load(await f.arrayBuffer()) };
  }
  async function xlWrite(x) {
    if (x.dir) {
      if (await hasFile(x.dir, '~$' + x.name)) throw new Error(`„${x.name}“ ist gerade in Excel offen – bitte schliessen und nochmals versuchen`);
      try { // 1 Backup pro Tag
        const bd = await x.dir.getDirectoryHandle('_Backups Rechnungs-App', { create: true });
        const bn = `${x.name.replace(/\.xlsx$/i, '')} ${iso(today())}.xlsx`;
        if (!(await hasFile(bd, bn))) { const w = await (await bd.getFileHandle(bn, { create: true })).createWritable(); await w.write(await (await x.fh.getFile()).arrayBuffer()); await w.close(); }
      } catch (e) { console.warn('Backup', e); }
    }
    const w = await x.fh.createWritable(); await w.write(x.book.save()); await w.close();
  }

  /** Zeile in der Gigs-Liste suchen */
  function djFind(book, h) {
    const gd = parseISO(h.gigDatum); if (!gd) return null;
    const sheet = `Bookings ${gd.getFullYear()}`; if (!book.sheetNames.includes(sheet)) return null;
    const c = book.cells(sheet), keys = [h.kurz, h.client, h.event, ...(h.suche || [])].filter(Boolean);
    let best = null;
    for (let r = 5; r < 600; r++) {
      const d = c['C' + r]; if (!d || typeof d.v !== 'number') continue;
      const diff = Math.abs(RAExcel.fromSerial(d.v) - gd) / 864e5; if (diff > 1.5) continue;
      const names = ['F', 'G', 'H'].map(k => c[k + r] && c[k + r].v).filter(v => typeof v === 'string' && v.trim());
      const score = (diff < .5 ? 2 : 0) + (names.some(n => keys.some(k => sim(n, k))) ? 3 : 0);
      if (!best || score > best.score) best = { row: r, score, names };
    }
    if (!best || best.score < 2) return null;
    const v = k => c[k + best.row] ? c[k + best.row].v : null;
    return { sheet, row: best.row, sure: best.score >= 3, label: best.names.slice(0, 2).join(' · '), liste: v('N'), erhalten: v('O'), status: v('R') };
  }
  /** Zeile in der Productions-Buchhaltung suchen (bestehend oder freie Zeile im richtigen Monat) */
  function prodFind(book, h) {
    const d = parseISO(h.projektDatum) || parseISO(h.datum);
    const sheet = `Aufträge ${d.getFullYear()}`; if (!book.sheetNames.includes(sheet)) return { error: `Blatt „${sheet}“ fehlt in der Buchhaltung` };
    const c = book.cells(sheet);
    const v = (k, r) => c[k + r] ? c[k + r].v : null;
    const heads = [];
    for (let r = 1; r < 600; r++) { const b = v('B', r); if (typeof b === 'string' && /^\d{2}\s+\D/.test(b) && !(c['B' + r] || {}).f) heads.push({ row: r, m: +b.slice(0, 2), label: b }); }
    const rowsOf = i => { const out = []; const end = heads[i + 1] ? heads[i + 1].row : 600; for (let r = heads[i].row + 1; r < end; r++) if ((c['B' + r] || {}).f || (c['L' + r] || {}).f) out.push(r); return out; };
    for (let i = 0; i < heads.length; i++) for (const r of rowsOf(i)) {
      if (sim(v('D', r), h.kurz || h.client) && sim(v('E', r), h.projekt) || (h.xl && h.xl.row === r && sim(v('E', r), h.projekt)))
        return { sheet, row: r, isNew: false, monat: heads[i].label, wert: v('H', r), status: v('I', r), label: [v('D', r), v('E', r)].filter(Boolean).join(' · ') };
    }
    const i = heads.findIndex(x => x.m === d.getMonth() + 1);
    if (i < 0) return { error: `Monat ${d.getMonth() + 1} fehlt im Blatt „${sheet}“` };
    const free = rowsOf(i).find(r => v('E', r) == null || v('E', r) === '');
    if (!free) return { error: `Im ${heads[i].label}-Block ist keine Zeile mehr frei – bitte in Excel eine Zeile einfügen`, monat: heads[i].label };
    return { sheet, row: free, isNew: true, monat: heads[i].label };
  }

  /** Was beim Abschliessen / Bezahlen in Excel geschrieben wird */
  function xlChanges(c, x, h, status, fixAmount) {
    const ch = [];
    if (c === 'dj') {
      const f = x.found;
      const datum = status === 'bezahlt' ? RAPdf.dmy(parseISO(h.bezahltAm) || today()) : RAPdf.dmy(parseISO(h.abgeschlossen) || today());
      ch.push([f.sheet, 'R' + f.row, `Rechnung ${nrText(h)} · ${status === 'bezahlt' ? 'bezahlt ' + datum : 'offen (versendet ' + datum + ')'}`]);
      if (x.book.cells(f.sheet).R4 == null || !x.book.cells(f.sheet).R4.v) ch.push([f.sheet, 'R4', 'Rechnung', { style: (x.book.cells(f.sheet).Q4 || {}).s }]);
      if ((fixAmount || status === 'bezahlt') && Number(f.erhalten) !== h.total) ch.push([f.sheet, 'O' + f.row, h.total]);
    } else {
      const f = x.found;
      if (f.isNew) {
        const art = x.book.validationList(f.sheet, 'F'), it = (h.leistungen || '').split(', ');
        ch.push([f.sheet, 'C' + f.row, parseISO(h.projektDatum) || parseISO(h.datum)], [f.sheet, 'D' + f.row, h.kurz || h.client], [f.sheet, 'E' + f.row, h.projekt]);
        const a = art.find(a => it.some(l => sim(l, a))); if (a) ch.push([f.sheet, 'F' + f.row, a]);
        if (h.leistungen) ch.push([f.sheet, 'G' + f.row, h.leistungen]);
        ch.push([f.sheet, 'H' + f.row, h.total]);
        if (h.kontakt) ch.push([f.sheet, 'J' + f.row, h.kontakt]);
      } else if (fixAmount && Number(f.wert) !== h.total) ch.push([f.sheet, 'H' + f.row, h.total]);
      ch.push([f.sheet, 'I' + f.row, status === 'bezahlt' ? 'bezahlt' : 'unbezahlt']);
      const cells = x.book.cells(f.sheet);
      if (f.isNew || !(cells['K' + f.row] || {}).v) ch.push([f.sheet, 'K' + f.row, parseISO(h.datum)]);
    }
    return ch;
  }

  /** Excel öffnen + Zeile suchen. Gibt {x, info} zurück; info = Text für die Anzeige */
  async function xlPrepare(h, ask) {
    const c = h.company;
    let x = null;
    try { x = await xlOpen(c, ask); } catch (e) { return { info: `${XL_LABEL[c]} konnte nicht gelesen werden: ${e.message}`, bad: true }; }
    if (!x) return { info: FS ? `${XL_LABEL[c]} nicht verbunden – in den Einstellungen wählen.` : `${XL_LABEL[c]} kann nur in Chrome am Mac aktualisiert werden.`, bad: true };
    x.found = c === 'dj' ? djFind(x.book, h) : prodFind(x.book, h);
    if (!x.found) return { x: null, info: `Gig am ${RAPdf.dmy(parseISO(h.gigDatum))} nicht in der Gigs-Liste gefunden – Excel bleibt unverändert.`, bad: true };
    if (x.found.error) return { x: null, info: x.found.error, bad: true };
    return { x };
  }

  /* --- Abschliessen-Dialog */
  let closing = null; // { h, x }
  async function openClose(h) {
    closing = { h, x: null };
    $('#clTitle').textContent = `Rechnung ${nrText(h)} abschliessen`;
    $('#clSum').innerHTML = `<b>${esc(h.client)}</b> · ${esc(h.event || h.projekt || '')} · <b>CHF ${RAPdf.fmt(h.total)}</b>${h.rabatt ? ` (inkl. Rabatt CHF ${RAPdf.fmt(h.rabatt)})` : ''}`;
    $('#clXl').innerHTML = '<div class="folder wait"><span class="dot"></span><div><b>Buchhaltung wird geprüft …</b></div></div>';
    $('#closeDlg').showModal();
    const p = await xlPrepare(h, true);
    closing.x = p.x;
    if (!p.x) { $('#clXl').innerHTML = `<div class="folder"><span class="dot"></span><div><b>Nur in der App</b><span>${esc(p.info)}</span></div></div>`; return; }
    const f = p.x.found, c = h.company;
    let html = '', diff = false;
    if (c === 'dj') {
      const ref = Number(f.erhalten) || Number(f.liste) || 0; diff = ref !== h.total;
      html = `<div class="folder ${diff ? 'wait' : 'ok'}"><span class="dot"></span><div><b>Gigs-Liste · Zeile ${f.row}${f.sure ? '' : ' (bitte prüfen)'}</b><span>${esc(f.label)} · Liste CHF ${RAPdf.fmt(f.liste || 0)} · erhalten CHF ${RAPdf.fmt(f.erhalten || 0)}</span>
        <span>${diff ? `⚠︎ Abweichung zur Rechnung (CHF ${RAPdf.fmt(h.total)})` : '✓ Betrag stimmt mit der Rechnung überein'}</span></div></div>`;
      if (diff) html += `<label class="check-row"><input type="checkbox" id="clFix" checked> „Gage erhalten“ auf CHF ${RAPdf.fmt(h.total)} setzen</label>`;
      html += `<p class="hint">Spalte R bekommt „Rechnung ${nrText(h)} · offen“.</p>`;
    } else if (f.isNew) {
      html = `<div class="folder ok"><span class="dot"></span><div><b>Buchhaltung · neue Zeile ${f.row} (${esc(f.monat)})</b><span>${esc(h.kurz || h.client)} · ${esc(h.projekt)} · CHF ${RAPdf.fmt(h.total)} · unbezahlt</span></div></div>`;
    } else {
      diff = Number(f.wert) !== h.total;
      html = `<div class="folder ${diff ? 'wait' : 'ok'}"><span class="dot"></span><div><b>Buchhaltung · Zeile ${f.row} (${esc(f.monat)})</b><span>${esc(f.label)} · Auftragswert CHF ${RAPdf.fmt(f.wert || 0)}${f.status ? ' · ' + esc(f.status) : ''}</span>
        <span>${diff ? `⚠︎ Abweichung zur Rechnung (CHF ${RAPdf.fmt(h.total)})` : '✓ Betrag stimmt mit der Rechnung überein'}</span></div></div>`;
      if (diff) html += `<label class="check-row"><input type="checkbox" id="clFix" checked> Auftragswert auf CHF ${RAPdf.fmt(h.total)} setzen</label>`;
    }
    $('#clXl').innerHTML = html;
  }
  async function doClose() {
    if (!closing) return;
    const { h, x } = closing, btn = $('#clGo');
    btn.disabled = true;
    try {
      h.abgeschlossen = iso(today());
      if (x) {
        if (!(await perm(x.fh, true))) throw new Error('Kein Schreibzugriff auf die Excel-Datei');
        const fix = $('#clFix') ? $('#clFix').checked : false;
        for (const [s, ref, val, opt] of xlChanges(h.company, x, h, 'offen', fix)) x.book.set(s, ref, val, opt);
        await xlWrite(x);
        h.xl = { sheet: x.found.sheet, row: x.found.row };
      }
      h.status = 'offen'; save(); renderBadge();
      $('#closeDlg').close();
      toast(x ? `✓ Abgeschlossen – in ${XL_LABEL[h.company]} eingetragen (Zeile ${h.xl.row})` : '✓ Abgeschlossen – Rechnung ist jetzt offen', 4500);
      if (last && last.hid === h.id) {
        last = null; $('#resultCard').hidden = true; $('#mailCard').hidden = true;
        await resetForm(); window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      if ($('#history').open) renderHistory();
    } catch (e) { h.abgeschlossen = null; console.error(e); toast('Fehler: ' + e.message, 6000); }
    finally { btn.disabled = false; }
  }
  async function setPaid(h, paid) {
    const prev = { status: h.status, bezahltAm: h.bezahltAm };
    h.status = paid ? 'bezahlt' : 'offen'; h.bezahltAm = paid ? iso(today()) : null;
    try {
      const p = await xlPrepare(h, true);
      if (p.x) {
        for (const [s, ref, val, opt] of xlChanges(h.company, p.x, h, h.status, false)) p.x.book.set(s, ref, val, opt);
        await xlWrite(p.x); h.xl = { sheet: p.x.found.sheet, row: p.x.found.row };
        toast(paid ? `✓ Bezahlt – ${XL_LABEL[h.company]} aktualisiert` : 'Wieder auf offen gesetzt');
      } else toast((paid ? '✓ Als bezahlt markiert' : 'Wieder offen') + ' (' + p.info + ')', 5000);
      save();
    } catch (e) { Object.assign(h, prev); console.error(e); toast('Fehler: ' + e.message, 6000); }
    renderBadge(); renderHistory();
  }
  /** Status aus Excel übernehmen (z. B. wenn in Excel „bezahlt“ eingetragen wurde) */
  async function xlSync(c) {
    try {
      const x = await xlOpen(c, false); if (!x) return;
      let n = 0;
      for (const h of S.history.filter(h => h.company === c && h.status === 'offen')) {
        const f = c === 'dj' ? djFind(x.book, h) : prodFind(x.book, h);
        if (!f || f.error || f.isNew) continue;
        if (/bezahlt/i.test(String(f.status || '')) && !/unbezahlt/i.test(String(f.status))) { h.status = 'bezahlt'; h.bezahltAm = h.bezahltAm || iso(today()); n++; }
      }
      if (n) { save(); renderBadge(); if ($('#history').open) renderHistory(); toast(`${n} Rechnung(en) laut Excel bezahlt`); }
    } catch (e) { console.warn('Sync', e); }
  }

  /* --- Rechnungs-Übersicht */
  let histFilter = 'offen';
  const stOf = h => h.status || 'offen';
  function dueOf(h) { return parseISO(h.faellig) || addDays(parseISO(h.datum), (S.settings[h.company] || {}).frist || 30); }
  function renderBadge() {
    const n = S.history.filter(h => h.company === co && stOf(h) === 'offen').length;
    const b = $('#openBadge'); b.hidden = !n; b.textContent = n;
  }
  function renderHistory() {
    const all = S.history.filter(h => h.company === co);
    const list = all.filter(h => histFilter === 'alle' || stOf(h) === histFilter || (histFilter === 'offen' && stOf(h) === 'erstellt')).slice(0, 80);
    const open = all.filter(h => stOf(h) === 'offen');
    $('#histSum').innerHTML = `Offen: <b>CHF ${RAPdf.fmt(open.reduce((s, h) => s + h.total, 0))}</b> (${open.length}) · Bezahlt ${new Date().getFullYear()}: <b>CHF ${RAPdf.fmt(all.filter(h => stOf(h) === 'bezahlt' && (h.bezahltAm || '').startsWith(String(new Date().getFullYear()))).reduce((s, h) => s + h.total, 0))}</b>`;
    $$('#histSeg button').forEach(b => b.classList.toggle('on', b.dataset.f === histFilter));
    const t = today();
    $('#historyList').innerHTML = list.length ? list.map(h => {
      const st = stOf(h), due = dueOf(h), over = st === 'offen' && due < t;
      const pill = st === 'bezahlt' ? `<em class="pill ok">bezahlt ${h.bezahltAm ? RAPdf.dmy(parseISO(h.bezahltAm)) : ''}</em>` : st === 'erstellt' ? '<em class="pill">nicht abgeschlossen</em>'
        : over ? `<em class="pill bad">überfällig ${Math.round((t - due) / 864e5)} T.</em>` : `<em class="pill wait">offen · fällig ${RAPdf.dmy(due)}</em>`;
      const act = st === 'erstellt' ? `<button class="btn primary sm" data-act="close" data-id="${h.id}">Abschliessen</button>`
        : st === 'offen' ? `<button class="btn primary sm" data-act="paid" data-id="${h.id}">✓ Bezahlt</button>`
          : `<button class="btn ghost sm" data-act="unpaid" data-id="${h.id}" title="Wieder auf offen">↺</button>`;
      return `<div class="inv ${st}${over ? ' over' : ''}"><div class="inv-main"><b>Nr. ${esc(nrText(h))} · ${esc(h.client)}</b><span>${esc(h.event || h.projekt || '')} · ${esc(RAPdf.dmy(parseISO(h.datum)))}${h.xl ? ` · ${esc(XL_LABEL[h.company])} Z. ${h.xl.row}` : ''}</span>${pill}</div><div class="inv-side"><b>CHF ${RAPdf.fmt(h.total)}</b>${act}</div></div>`;
    }).join('') : `<p class="hint">${histFilter === 'offen' ? 'Keine offenen Rechnungen 🎉' : 'Noch keine Rechnungen.'}</p>`;
  }
  async function pickXl(c) {
    try {
      const [fh] = await window.showOpenFilePicker({ id: 'ra-xl-' + c, types: [{ description: 'Excel', accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] } }] });
      XL[c] = fh; await idb.set('xl-' + c, fh); toast('✓ Verbunden: ' + fh.name); renderFolders();
    } catch (e) { if (e.name !== 'AbortError') toast(e.message); }
  }

  /* ------------------------------------------------------------ Init */
  async function init() {
    initLogo(); initFx(); initCombo();
    $$('.tabs button').forEach(b => b.onclick = () => b.dataset.co !== co && setCo(b.dataset.co));
    $('#moreBtn').onclick = () => { $('#moreFields').hidden = !$('#moreFields').hidden; };
    $('#addItem').onclick = () => { addItem(); $('#items').lastElementChild.querySelector('input').focus(); };
    ['#d_event', '#d_gage', '#p_projekt'].forEach(s => $(s).addEventListener('input', updateAll));
    $('#d_datum').addEventListener('change', () => { suggestNr(); updateAll(); });
    $('#r_datum').addEventListener('change', () => { suggestNr(); updateAll(); });
    $('#r_faellig').addEventListener('change', e => e.target.dataset.touched = '1');
    $('#r_nr').addEventListener('input', e => e.target.dataset.touched = '1');
    $('#p_datum').addEventListener('change', updateAll);
    $('#createBtn').onclick = create;
    $('#savePdf').onclick = async () => {
      if (!last) return;
      if (navigator.canShare && navigator.canShare({ files: [last.file] }) && MOBILE) { try { await navigator.share({ files: [last.file] }); } catch (e) { } }
      else download();
    };
    $('#reword').onclick = compose;
    $('#rabattBtn').onclick = () => {
      const box = $('#rabattBox'); box.hidden = !box.hidden;
      $('#rabattBtn').textContent = box.hidden ? '+ Rabatt geben' : '− Kein Rabatt';
      if (!box.hidden) $('#r_rabatt').focus(); else $('#r_rabatt').value = '';
      updateAll();
    };
    $('#r_rabatt').addEventListener('input', updateAll);
    $('#rabattSeg').onclick = e => {
      const b = e.target.closest('button'); if (!b || b.dataset.m === rabattMode) return;
      // Wert beim Umschalten umrechnen, damit der Rabatt gleich bleibt
      const rb = rabatt();
      rabattMode = b.dataset.m;
      $$('#rabattSeg button').forEach(x => x.classList.toggle('on', x === b));
      if (rb) $('#r_rabatt').value = rabattMode === 'pct' ? String(Math.round(rb.pct * 100) / 100) : rb.betrag.toFixed(2);
      updateAll();
    };
    $('#toneSeg').onclick = e => { const b = e.target.closest('button'); if (!b) return; tone = b.dataset.tone; $$('#toneSeg button').forEach(x => x.classList.toggle('on', x === b)); compose(); };
    $('#sharePdf').onclick = sharePdf;
    $('#mailto').onclick = mailto;
    $('#copyMail').onclick = () => navigator.clipboard.writeText(`${$('#m_subject').value}\n\n${$('#m_body').value}`).then(() => toast('Text kopiert'));
    $('#settingsBtn').onclick = openSettings;
    $('#closeSettings').onclick = () => { readSenderFields(); $('#settings').close(); welcomeCheck(); };
    $('#senderSeg').onclick = e => { const b = e.target.closest('button'); if (b) { readSenderFields(); senderTab(b.dataset.c); } };
    $('#saveSettings').onclick = () => { readSenderFields(); $('#settings').close(); welcomeCheck(); toast('✓ Gespeichert'); };
    $('#historyBtn').onclick = () => { renderHistory(); $('#history').showModal(); xlSync(co); };
    $('#histSeg').onclick = e => { const b = e.target.closest('button'); if (b) { histFilter = b.dataset.f; renderHistory(); } };
    $('#historyList').onclick = e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const h = S.history.find(x => x.id === b.dataset.id); if (!h) return;
      if (b.dataset.act === 'close') openClose(h);
      else setPaid(h, b.dataset.act === 'paid');
    };
    $('#finishBtn').onclick = () => { const h = last && S.history.find(x => x.id === last.hid); if (h) openClose(h); };
    $('#clGo').onclick = doClose;
    $('#clCancel').onclick = () => $('#closeDlg').close();
    $$('[data-pickxl]').forEach(b => b.onclick = () => pickXl(b.dataset.pickxl));
    $('#closeHistory').onclick = () => $('#history').close();
    $$('[data-pick]').forEach(b => b.onclick = () => pickFolder(b.dataset.pick));
    $('#exportBtn').onclick = exportData;
    $('#importFile').onchange = e => { if (e.target.files[0]) importData(e.target.files[0]); e.target.value = ''; };
    $('#manualSetup').onclick = openSettings;
    $('#gigChips').onclick = async e => {
      const b = e.target.closest('.chip'); if (!b) return;
      if (b.dataset.perm) { if (await perm(handles.dj, true)) { await loadGigs(); suggestNr(); renderFolders(); } return; }
      pickGig(gigs[+b.dataset.i], b);
    };

    if (FS) {
      for (const c of ['dj', 'prod']) { try { handles[c] = (await idb.get('dir-' + c)) || null; XL[c] = (await idb.get('xl-' + c)) || null; } catch (e) { } }
    }
    setCo(co, true);
    loadGigs(); renderBadge(); xlSync('dj'); xlSync('prod');
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      const had = !!navigator.serviceWorker.controller; let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded) { reloaded = true; location.reload(); } });
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => { });
    }
  }
  document.addEventListener('DOMContentLoaded', init);
})();
