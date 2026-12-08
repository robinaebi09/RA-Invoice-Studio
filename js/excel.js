/* Minimaler XLSX-Editor: ändert nur einzelne Zellen direkt im XML.
 * Formatierung, Formeln, Dropdowns, Bilder usw. bleiben unverändert erhalten.
 * Zellen mit Formeln werden nie überschrieben. */
(function () {
  const dec = new TextDecoder(), enc = new TextEncoder();
  const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const colNum = c => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
  const colName = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const split = ref => { const m = ref.match(/^([A-Z]+)(\d+)$/); return { col: m[1], row: +m[2] }; };
  const attr = (a, k) => { const m = a.match(new RegExp('\\b' + k + '="([^"]*)"')); return m ? m[1] : null; };

  /** Excel-Seriennummer <-> Datum (lokal, ohne Uhrzeit) */
  const toSerial = d => (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 864e5;
  const fromSerial = n => { const t = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 864e5); return new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()); };

  function load(buf) {
    const files = fflate.unzipSync(new Uint8Array(buf));
    const text = p => files[p] ? dec.decode(files[p]) : '';
    const changed = {};
    const get = p => changed[p] ?? text(p);

    const sst = [];
    const sx = text('xl/sharedStrings.xml');
    for (const m of sx.matchAll(/<si>([\s\S]*?)<\/si>/g)) sst.push(unesc([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('')));

    const rels = {};
    for (const m of text('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b([^>]*)\/?>/g)) {
      const id = attr(m[1], 'Id'), t = attr(m[1], 'Target');
      rels[id] = t.startsWith('/') ? t.slice(1) : 'xl/' + t;
    }
    const sheets = {};
    for (const m of text('xl/workbook.xml').matchAll(/<sheet\b([^>]*)\/>/g)) sheets[unesc(attr(m[1], 'name'))] = rels[attr(m[1], 'r:id')];

    function path(name) { const p = sheets[name]; if (!p) throw new Error(`Blatt „${name}“ nicht gefunden`); return p; }

    /** alle Zellen eines Blatts: { 'C11': {v, s, f} } */
    function cells(name) {
      const out = {};
      for (const m of get(path(name)).matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const a = m[1], body = m[2] || '', r = attr(a, 'r'); if (!r) continue;
        const t = attr(a, 't'), vm = body.match(/<v>([\s\S]*?)<\/v>/);
        let v = null;
        if (t === 's' && vm) v = sst[+vm[1]];
        else if (t === 'inlineStr') v = unesc([...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join(''));
        else if ((t === 'str' || t === 'e') && vm) v = unesc(vm[1]);
        else if (t === 'b' && vm) v = vm[1] === '1';
        else if (vm && vm[1] !== '') v = Number(vm[1]);
        out[r] = { v, s: attr(a, 's'), f: /<f\b/.test(body) };
      }
      return out;
    }

    /** Zellwert setzen. value: Zahl, Text, Date oder null (leeren). */
    function set(name, ref, value, opt = {}) {
      const p = path(name); let xml = get(p);
      const { col, row } = split(ref);
      if (value instanceof Date) value = toSerial(value);
      const build = s => {
        const sa = s != null ? ` s="${s}"` : '';
        if (value == null || value === '') return `<c r="${ref}"${sa}/>`;
        if (typeof value === 'number') return `<c r="${ref}"${sa}><v>${value}</v></c>`;
        return `<c r="${ref}"${sa} t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
      };
      const rowRe = new RegExp(`<row\\b[^>]*\\br="${row}"[^>]*?(?:\\/>|>[\\s\\S]*?<\\/row>)`);
      const rm = xml.match(rowRe);
      if (!rm) {
        const s = opt.style ?? styleAbove(name, col, row);
        const newRow = `<row r="${row}">${build(s)}</row>`;
        let inserted = false;
        xml = xml.replace(/<row\b[^>]*\br="(\d+)"/g, (m0, r) => { if (!inserted && +r > row) { inserted = true; return newRow + m0; } return m0; });
        if (!inserted) xml = xml.includes('<sheetData/>') ? xml.replace('<sheetData/>', () => `<sheetData>${newRow}</sheetData>`) : xml.replace('</sheetData>', () => newRow + '</sheetData>');
      } else {
        let r0 = rm[0];
        const head = r0.match(/^<row\b[^>]*?(?=\/?>)/)[0].replace(/\sspans="[^"]*"/, '');
        let body = r0.endsWith('/>') ? '' : r0.slice(r0.indexOf('>') + 1, -'</row>'.length);
        const cre = new RegExp(`<c\\b[^>]*\\br="${ref}"[^>]*?(?:\\/>|>[\\s\\S]*?<\\/c>)`);
        const cm = body.match(cre);
        if (cm) {
          if (/<f\b/.test(cm[0])) throw new Error(`Zelle ${ref} enthält eine Formel – nicht überschrieben`);
          const s = opt.style ?? attr(cm[0].match(/^<c\b[^>]*/)[0], 's');
          const nc = build(s); body = body.replace(cm[0], () => nc);
        } else {
          const s = opt.style ?? styleAbove(name, col, row);
          const n = colNum(col); let done = false;
          body = body.replace(/<c\b[^>]*\br="([A-Z]+)\d+"/g, (m0, c) => { if (!done && colNum(c) > n) { done = true; return build(s) + m0; } return m0; });
          if (!done) body += build(s);
        }
        const nr = `${head}>${body}</row>`; xml = xml.replace(r0, () => nr);
      }
      // Dimension erweitern
      xml = xml.replace(/<dimension ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\/>/, (m0, c1, r1, c2, r2) =>
        `<dimension ref="${c1}${r1}:${colName(Math.max(colNum(c2), colNum(col)))}${Math.max(+r2, row)}"/>`);
      changed[p] = xml;
    }
    function styleAbove(name, col, row) {
      const c = cells(name);
      for (let r = row - 1; r > 0; r--) { const x = c[col + r]; if (x && x.s != null) return x.s; }
      return null;
    }

    function save() {
      // Formeln beim Öffnen neu berechnen lassen
      let wb = text('xl/workbook.xml');
      if (!/fullCalcOnLoad/.test(wb)) wb = wb.replace(/<calcPr\b/, '<calcPr fullCalcOnLoad="1"');
      changed['xl/workbook.xml'] = wb;
      const out = {};
      for (const [k, v] of Object.entries(files)) out[k] = changed[k] != null ? enc.encode(changed[k]) : v;
      return fflate.zipSync(out, { level: 6 });
    }
    function validationList(name, col) {
      const xml = get(path(name));
      for (const m of xml.matchAll(/<dataValidation\b([^>]*)>([\s\S]*?)<\/dataValidation>/g)) {
        const sq = attr(m[1], 'sqref') || '';
        if (sq.split(/\s+/).some(r => r.startsWith(col))) { const f = m[2].match(/<formula1>"([^"]*)"<\/formula1>/); if (f) return unesc(f[1]).split(','); }
      }
      return [];
    }
    return { sheetNames: Object.keys(sheets), cells, set, save, validationList };
  }

  window.RAExcel = { load, toSerial, fromSerial, colNum, colName };
})();
