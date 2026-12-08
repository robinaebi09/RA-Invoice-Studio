/* Rechnungs-PDFs für Robin Aebi DJ und Robin Aebi Productions.
 * Layout 1:1 nach den bisherigen Excel-Rechnungen ausgemessen (Koordinaten in pt, von oben).
 * Seite 2: Swiss QR-Rechnung (SPC 0200), Layout wie UBS QR-Portal. */
(function () {
  const { PDFDocument, rgb, degrees, StandardFonts } = PDFLib;
  const W = 595.28, H = 841.89;
  const cache = {};

  async function bytes(url) {
    if (!cache[url]) cache[url] = fetch(url).then(r => { if (!r.ok) throw new Error(url); return r.arrayBuffer(); });
    return cache[url];
  }

  const hex = h => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
  const gray = v => rgb(v, v, v);
  const BLACK = rgb(0, 0, 0), WHITE = rgb(1, 1, 1);

  const fmt = v => {
    const [i, d] = Math.abs(Number(v) || 0).toFixed(2).split('.');
    return (v < 0 ? '-' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, "'") + '.' + d;
  };
  const fmtQR = v => fmt(v).replace(/'/g, ' ');
  const ibanGroups = iban => iban.replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim();
  const dmy = d => d ? `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}` : '';

  function splitStreet(s) {
    s = (s || '').trim();
    const m = s.match(/^(.*?)\s+(\d+\s*[a-zA-Z]?(?:\s*[-\/]\s*\d+[a-zA-Z]?)?)$/);
    return m ? { street: m[1], nr: m[2] } : { street: s, nr: '' };
  }
  function splitPlzOrt(s) {
    const m = (s || '').trim().match(/^(?:[A-Z]{1,2}-)?(\d{4,5})\s+(.+)$/);
    return m ? { plz: m[1], ort: m[2] } : { plz: '', ort: (s || '').trim() };
  }
  function guessCountry(plz, given) {
    if (given) return given.toUpperCase().slice(0, 2);
    return plz && plz.length === 5 ? 'DE' : 'CH';
  }

  /** Debitor für QR – nur wenn Name + PLZ/Ort vorhanden. */
  function qrDebtor(client) {
    if (!client || !client.name) return null;
    const { street, nr } = splitStreet(client.strasse);
    const { plz, ort } = splitPlzOrt(client.plzOrt);
    if (!plz || !ort) return null;
    return { name: client.name, street, nr, plz, ort, country: guessCountry(plz, client.land) };
  }

  function qrPayload(cred, amount, deb, msg) {
    const L = ['SPC', '0200', '1', cred.iban.replace(/\s/g, ''),
      'S', cred.qrName, cred.qrStreet, cred.qrNr, cred.qrPlz, cred.qrOrt, 'CH',
      '', '', '', '', '', '', '',
      Number(amount).toFixed(2), 'CHF'];
    if (deb) L.push('S', deb.name.slice(0, 70), deb.street.slice(0, 70), deb.nr.slice(0, 16), deb.plz, deb.ort.slice(0, 35), deb.country);
    else L.push('', '', '', '', '', '', '');
    L.push('NON', '', (msg || '').slice(0, 140), 'EPD');
    return L.join('\n');
  }

  async function fonts(doc) {
    doc.registerFontkit(fontkit);
    const e = async (u) => doc.embedFont(await bytes(u), { subset: false });
    const [cal, calB, ari, ariB] = await Promise.all([
      e('fonts/Carlito-Regular.ttf'), e('fonts/Carlito-Bold.ttf'),
      e('fonts/LiberationSans-Regular.ttf'), e('fonts/LiberationSans-Bold.ttf')]);
    const zapf = await doc.embedFont(StandardFonts.ZapfDingbats);
    return { cal, calB, ari, ariB, zapf };
  }

  function painter(page) {
    const P = {
      text(x, y, s, font, size, color = BLACK) { if (s) page.drawText(String(s), { x, y: H - y, size, font, color }); },
      right(xr, y, s, font, size, color = BLACK) { if (s) P.text(xr - font.widthOfTextAtSize(String(s), size), y, s, font, size, color); },
      center(cx, y, s, font, size, color = BLACK) { if (s) P.text(cx - font.widthOfTextAtSize(String(s), size) / 2, y, s, font, size, color); },
      rect(x0, y0, x1, y1, color) { page.drawRectangle({ x: x0, y: H - y1, width: x1 - x0, height: y1 - y0, color }); },
      line(x0, y0, x1, y1, t = 1, color = BLACK) { page.drawLine({ start: { x: x0, y: H - y0 }, end: { x: x1, y: H - y1 }, thickness: t, color }); },
      fit(s, font, size, maxW, min = 6) { while (size > min && font.widthOfTextAtSize(s, size) > maxW) size -= 0.25; return size; },
      wrap(s, font, size, maxW) {
        const out = [];
        for (const para of String(s || '').split(/\n/)) {
          let cur = '';
          for (const w of para.split(/\s+/).filter(Boolean)) {
            const t = cur ? cur + ' ' + w : w;
            if (font.widthOfTextAtSize(t, size) > maxW && cur) { out.push(cur); cur = w; } else cur = t;
          }
          out.push(cur);
        }
        return out.filter((l, i, a) => l || a.length === 1);
      },
    };
    return P;
  }

  /* ---------------------------------------------------------------- DJ Seite 1 */
  async function djPage(doc, F, d) {
    const page = doc.addPage([W, H]); const P = painter(page); const s = d.sender;
    const g1 = gray(0.859), g2 = rgb(0.906, 0.902, 0.902);
    P.text(51.8, 85.4, 'INVOICE', F.calB, 20);
    P.rect(48.7, 101.9, 551.6, 159.7, BLACK);
    const logo = await doc.embedPng(await bytes('assets/logo-dj-bar.png'));
    page.drawImage(logo, { x: 257.27, y: H - 188.35, width: 122.57, height: 111.79 });

    let y = 182.0;
    for (const z of [s.ahv ? 'AHV ' + s.ahv.replace(/^AHV\s*/i, '') : null, s.strasse, s.plzOrt, s.telefon && 'P: ' + s.telefon, s.email && 'E: ' + s.email].filter(Boolean)) {
      P.text(50.7, y, z, F.cal, 11); y += 14.4;
    }
    P.text(50.8, 279.5, 'Invoice Number:', F.calB, 12);
    P.text(382.1, 279.2, String(d.nr).padStart(3, '0'), F.cal, 11, hex('#4472c4'));
    P.text(50.8, 303.3, 'Invoice Date:', F.calB, 12);
    P.text(382.1, 303.1, dmy(d.datum), F.cal, 11);

    P.text(51.2, 331.5, 'Bill To', F.calB, 15);
    y = 348.3;
    for (const z of billLines(d.client).slice(0, 4)) { P.text(50.8, y, z, F.ari, P.fit(z, F.ari, 11, 320)); y += 22.5; }

    P.rect(48.7, 427.0, 551.6, 456.0, g1);
    P.rect(380.2, 455.8, 551.6, 484.8, g2);
    P.rect(380.2, 484.7, 551.6, 513.7, g1);
    P.center((48.7 + 379.8) / 2, 446.1, 'Description', F.calB, 14.1);
    P.center((379.8 + 551.6) / 2, 446.1, 'AMOUNT', F.calB, 14.1);
    P.text(50.7, 474.0, d.beschreibung, F.cal, P.fit(d.beschreibung, F.cal, 11, 325));
    const sub = d.subtotal ?? d.total, rb = d.rabatt && d.rabatt.betrag > 0 ? d.rabatt : null;
    const R = rb ? 28.9 : 0;
    P.text(386.4, 474.0, 'CHF', F.cal, 11);
    P.right(547.1, 474.0, fmt(sub), F.cal, 11);
    if (rb) {
      P.rect(380.2, 484.7, 551.6, 513.6, g2);
      P.text(50.7, 502.9, rb.label, F.cal, 11);
      P.text(386.4, 502.9, 'CHF', F.cal, 11);
      P.right(547.1, 502.9, '-' + fmt(rb.betrag), F.cal, 11);
    }
    P.rect(380.2, 484.7 + R, 551.6, 513.7 + R, g1);
    P.right(378.2, 503.8 + R, 'TOTAL', F.calB, 14.1);
    P.text(385.6, 502.4 + R, 'CHF', F.calB, 14.1);
    P.right(546.0, 502.4 + R, fmt(d.total), F.calB, 14.1);
    P.rect(385.6, 506.1 + R, 546.9, 507.1 + R, BLACK);
    for (const yy of [427.0, 455.8, 484.7].concat(rb ? [513.6] : [])) P.line(48.7, yy, 552.0, yy);
    P.line(380.2, 513.5 + R, 552.0, 513.5 + R);
    P.line(48.7, 427.0, 48.7, 485.2 + R); P.line(380.2, 427.0, 380.2, 514.0 + R); P.line(551.5, 427.0, 551.5, 514.0 + R);

    P.rect(48.7, 542.4 + R, 551.6, 579.1 + R, g1);
    P.center((48.7 + 379.8) / 2, 559.0 + R, 'Payment Info', F.calB, 14.1);
    P.center((48.7 + 379.8) / 2, 573.4 + R, '(Payment address above)', F.ariB, 10.1);
    P.text(50.7, 598.7 + R, 'Bank Transfer', F.cal, 11);
    P.text(382.1, 591.4 + R, s.iban.replace(/\s/g, '') + ' / UBS', F.cal, 11);
    P.text(382.1, 605.8 + R, (s.bank || 'UBS Switzerland AG').replace(/^UBS\s*/, ''), F.cal, 11);
    P.text(50.7, 632.2 + R, 'TWINT', F.cal, 11);
    P.text(382.1, 632.2 + R, ' ' + (s.twint || s.telefon || ''), F.cal, 11);
    for (const yy of [542.4, 579.0, 610.6, 646.2]) P.line(48.7, yy + R, 552.0, yy + R);
    for (const x of [48.7, 380.2, 551.5]) P.line(x, 542.0 + R, x, 646.7 + R);

    P.text(50.7, 664.3 + R, 'Terms & Conditions', F.calB, 11);
    y = 700.2 + R;
    for (const z of ['Selbstständige Erwerbstätigkeit, Beiträge der', 'Sozialversicherungen (AHV, IV EO) werden', 'durch den Auftragnehmer abgerechnet.']) { P.text(50.7, y, z, F.cal, 11); y += 14.45; }
    P.text(50.7, 773.0 + R, `Payment is due within ${s.frist || 30} days`, F.cal, 11);
  }

  function billLines(c) {
    if (!c) return [];
    return [c.name, c.zusatz, c.strasse, c.plzOrt, c.extra].map(x => (x || '').trim()).filter(Boolean);
  }

  /* ---------------------------------------------------------------- Productions Seite 1 */
  async function prodPage(doc, F, d) {
    const page = doc.addPage([W, H]); const P = painter(page); const s = d.sender;
    const band = gray(0.969), band2 = gray(0.937), peach = rgb(0.984, 0.886, 0.835), yellow = rgb(0.957, 0.741, 0.243);
    const c66 = hex('#666666'), c80 = hex('#808080'), c11 = hex('#111111');

    const logo = await doc.embedPng(await bytes('assets/logo-black.png'));
    const lw = 75, lh = lw * logo.height / logo.width;
    page.drawImage(logo, { x: 62.6, y: H - 67.7 - lh, width: lw, height: lh });

    P.right(527.3, 78.8, 'DATUM', F.ariB, 9, c66);
    P.right(527.2, 98.2, dmy(d.datum), F.ariB, 11, c11);
    // gelbes Pfeil-Icon
    const ax = 491, ay = 114, as = 31;
    page.drawRectangle({ x: ax, y: H - ay - as, width: as, height: as, borderColor: yellow, borderWidth: 2.6 });
    P.line(ax + 21, ay + 10, ax + 11, ay + 20, 2.4, yellow);
    page.drawSvgPath('M 0 0 L 0 8 L 8 8', { x: ax + 9.6, y: H - ay - 13.4, borderColor: yellow, borderWidth: 2.4 });

    P.text(55.6, 148.0, 'Rechnung', F.ariB, 30, c11);
    P.rect(50.9, 161.1, 529.3, 191.9, band);
    P.text(53.5, 187.1, d.titel, F.ariB, P.fit(d.titel, F.ariB, 15, 470));

    P.text(52.7, 216.1, 'RECHNUNGS-NR.', F.ariB, 9, c66);
    P.text(52.7, 229.8, 'FÄLLIG AM', F.ariB, 9, c66);
    P.text(52.7, 243.5, 'KUNDE / FIRMA', F.ariB, 9, c66);
    P.text(52.7, 257.2, 'ADRESSE', F.ariB, 9, c66);
    P.text(259.2, 215.5, String(d.nr), F.ariB, 9, c66);
    P.text(259.2, 229.2, dmy(d.faellig), F.ariB, 9, c66);
    const cl = billLines(d.client);
    if (cl[0]) P.text(259.2, 243.5, cl[0], F.ariB, P.fit(cl[0], F.ariB, 9, 265), c80);
    cl.slice(1, 4).forEach((z, i) => P.text(259.2, 257.2 + i * 15.2, z, F.ariB, P.fit(z, F.ariB, 9, 265), c80));
    const shift = Math.max(0, (cl.length - 3) * 15.2);

    P.rect(50.9, 275.5 + shift, 529.3, 296.6 + shift, band2);
    const hy = 306.5 + shift;
    P.text(52.8, hy, 'POS.', F.ariB, 10, c11);
    P.text(91.8, hy, 'LEISTUNG', F.ariB, 10, c11);
    P.text(259.2, hy - 0.9, 'UMFANG / BESCHRIEB', F.ariB, 9, c11);
    P.text(415.5, hy, 'MENGE', F.ariB, 10, c11);
    P.text(479.0, hy, 'PREIS', F.ariB, 10, c11);
    P.text(479.0, hy + 12.9, '(CHF)', F.ariB, 10, c11);

    const items = d.items;
    const top = 330 + shift, bottom = 540;
    const step = Math.min(48.7, (bottom - top) / Math.max(1, items.length));
    items.forEach((it, i) => {
      const yc = top + step * i + Math.min(25, step / 2);
      const lsz = step < 30 ? 9 : 10, bsz = step < 30 ? 8 : 9;
      const ll = P.wrap(it.leistung, F.ari, lsz, 158);
      const bl = P.wrap(it.beschrieb, F.ari, bsz, 150);
      P.text(52.8, yc, it.pos || String(i + 1), F.ari, lsz);
      ll.forEach((l, k) => P.text(91.8, yc - (ll.length - 1) * (lsz + 1.2) / 2 + k * (lsz + 1.2), l, F.ari, lsz));
      bl.forEach((l, k) => P.text(259.2, yc - (bl.length - 1) * 11.2 / 2 + k * 11.2 - 0.4, l, F.ari, bsz));
      P.right(448.6, yc, String(it.menge ?? 1), F.ari, lsz);
      P.right(518.7, yc, fmt(it.menge * it.preis), F.ari, lsz);
    });

    P.rect(50.9, 549.9, 413.7, 598.4, band); P.rect(413.6, 549.9, 529.3, 598.4, peach);
    P.rect(50.9, 598.3, 413.7, 617.1, band); P.rect(413.6, 598.3, 529.3, 617.1, yellow);
    const rb = d.rabatt && d.rabatt.betrag > 0 ? d.rabatt : null;
    P.text(52.9, 561.2, 'Zwischentotal', F.ariB, 11, c11);
    P.right(527.0, 561.2, fmt(d.subtotal ?? d.total) + ' CHF', F.ari, 12, c11);
    if (rb) {
      P.text(52.9, 577.8, rb.label, F.ari, 11, c11);
      P.right(527.0, 577.8, '-' + fmt(rb.betrag) + ' CHF', F.ari, 12, c11);
    }
    P.text(52.9, 594.5, 'TOTAL', F.ariB, 11, c11);
    P.right(527.0, 594.5, fmt(d.total) + ' CHF', F.ariB, 12, c11);

    P.text(52.9, 641.3, 'ZAHLUNGSINFORMATIONEN', F.ariB, 11);
    P.text(52.7, 663.3, `${s.firma} · ${s.bank || 'UBS Switzerland AG'}`, F.ari, 9, c11);
    P.text(52.7, 674.5, 'IBAN: ' + ibanGroups(s.iban) + (s.bic ? '  ·  BIC: ' + s.bic : ''), F.ari, 9, c11);
    const cx = 472.6;
    P.center(cx, 658.3, `Zahlbar innert ${s.frist || 14} Tagen nach`, F.ari, 8);
    P.center(cx, 668.5, 'Erhalt. Bitte um pünktliche', F.ari, 8);
    P.center(cx, 678.7, 'Überweisung. Danke!', F.ari, 8);
    P.rect(50.9, 687.3, 529.3, 715.5, band);
    P.text(52.7, 698.6, [s.inhaber, s.strasse, s.plzOrt].filter(Boolean).join('  ·  '), F.ari, 9, c11);
    P.text(52.7, 710.2, [s.telefon, s.email, s.uid && 'UID ' + s.uid.replace(/^UID\s*:?\s*/i, '')].filter(Boolean).join('  ·  '), F.ari, 9, c11);
  }

  /* ---------------------------------------------------------------- QR-Seite */
  function qrPage(doc, F, cred, amount, client, msg) {
    const page = doc.addPage([W, H]); const P = painter(page);
    const R = F.ari, B = F.ariB;
    const deb = qrDebtor(client);
    const kred = [ibanGroups(cred.iban), cred.qrName, `${cred.qrStreet} ${cred.qrNr}`.trim(), `${cred.qrPlz} ${cred.qrOrt}`];
    const debL = deb ? [deb.name, `${deb.street} ${deb.nr}`.trim(), `${deb.country !== 'CH' ? deb.country + '-' : ''}${deb.plz} ${deb.ort}`] : null;

    kred.slice(1).forEach((z, i) => P.text(340.2, 56.7 + i * 13.2, z, R, 12));
    if (debL) debL.forEach((z, i) => P.text(56.7, 158.7 + i * 13.2, z, R, 12));

    P.line(0, 544.3, W, 544.3, 0.5); P.line(175.7, 544.3, 175.7, H, 0.5);
    P.text(254.6, 540.0, 'Vor der Einzahlung abzutrennen', R, 6);
    P.rect(566, 539, 584, 549.5, WHITE);
    page.drawText('✂', { x: 569.2, y: H - 548.0, size: 11, font: F.zapf });
    P.rect(170.2, 811, 181.2, 829, WHITE);
    page.drawText('✂', { x: 171.4, y: H - 827.6, size: 11, font: F.zapf, rotate: degrees(90) });

    const corners = (x, y, w, h) => {
      const l = 8, t = 0.75;
      [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]].forEach(([px, py, dx, dy]) => {
        P.line(px, py, px + dx * l, py, t); P.line(px, py, px, py + dy * l, t);
      });
    };

    P.text(14.2, 567.2, 'Empfangsschein', B, 11);
    P.text(14.2, 583.1, 'Konto / Zahlbar an', B, 6);
    kred.forEach((z, i) => P.text(14.2, 592.1 + i * 9, z, R, 8));
    P.text(14.2, 637.1, debL ? 'Zahlbar durch' : 'Zahlbar durch (Name/Adresse)', B, 6);
    if (debL) debL.forEach((z, i) => P.text(14.2, 646.1 + i * 9, z, R, P.fit(z, R, 8, 150)));
    else corners(14.2, 641, 147, 57);
    P.text(14.2, 741.8, 'Währung', B, 6); P.text(14.2, 752.8, 'CHF', R, 8);
    P.text(48.2, 741.8, 'Betrag', B, 6); P.text(48.2, 752.8, fmtQR(amount), R, 8);
    P.right(161.6, 781.5, 'Annahmestelle', B, 6);

    P.text(189.9, 567.2, 'Zahlteil', B, 11);
    qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
    const qr = qrcode(0, 'M'); qr.addData(qrPayload(cred, amount, deb, msg), 'Byte'); qr.make();
    const n = qr.getModuleCount(), size = 130.4, mod = size / n;
    let path = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) {
      const x = c * mod, y = r * mod, m = mod + 0.02;
      path += `M${x.toFixed(3)} ${y.toFixed(3)}h${m.toFixed(3)}v${m.toFixed(3)}h-${m.toFixed(3)}z`;
    }
    page.drawSvgPath(path, { x: 189.9, y: H - 592.4, color: BLACK });
    const cx = 189.9 + size / 2, cy = H - 592.4 - size / 2, s7 = 19.84, s6 = 17.0, al = 10, ab = 3.3;
    page.drawRectangle({ x: cx - s7 / 2, y: cy - s7 / 2, width: s7, height: s7, color: WHITE });
    page.drawRectangle({ x: cx - s6 / 2, y: cy - s6 / 2, width: s6, height: s6, color: BLACK });
    page.drawRectangle({ x: cx - ab / 2, y: cy - al / 2, width: ab, height: al, color: WHITE });
    page.drawRectangle({ x: cx - al / 2, y: cy - ab / 2, width: al, height: ab, color: WHITE });

    P.text(189.9, 743.4, 'Währung', B, 8); P.text(189.9, 756.4, 'CHF', R, 10);
    P.text(232.4, 743.4, 'Betrag', B, 8); P.text(232.4, 756.4, fmtQR(amount), R, 10);

    P.text(334.5, 564.8, 'Konto / Zahlbar an', B, 8);
    kred.forEach((z, i) => P.text(334.5, 575.8 + i * 11, z, R, 10));
    let y = 630.8;
    if (msg) {
      P.text(334.5, y, 'Zusätzliche Informationen', B, 8);
      const ml = P.wrap(msg, R, 10, 250).slice(0, 2);
      ml.forEach((l, i) => P.text(334.5, y + 11 + i * 11, l, R, 10));
      y += 22 + ml.length * 11;
    }
    P.text(334.5, y, debL ? 'Zahlbar durch' : 'Zahlbar durch (Name/Adresse)', B, 8);
    if (debL) debL.forEach((z, i) => P.text(334.5, y + 11 + i * 11, z, R, P.fit(z, R, 10, 250)));
    else corners(334.5, y + 4, 184, 70);
  }

  /** d: {company:'dj'|'prod', sender, nr, datum(Date), faellig, client, beschreibung|titel, items, total} */
  async function buildInvoice(d) {
    const doc = await PDFDocument.create();
    const F = await fonts(doc);
    const title = d.company === 'dj'
      ? `Invoice ${String(d.nr).padStart(3, '0')} - ${d.beschreibung}`
      : `Rechnung ${d.nr} - ${d.titel}`;
    doc.setTitle(title); doc.setAuthor(d.sender.firma || 'Robin Aebi'); doc.setCreator('RA Rechnungen');
    doc.setKeywords([`nr:${d.nr}`, `company:${d.company}`]);
    if (d.company === 'dj') await djPage(doc, F, d); else await prodPage(doc, F, d);
    qrPage(doc, F, d.sender, d.total, d.client, d.company === 'dj' ? d.beschreibung : d.titel);
    return doc.save();
  }

  /** Liest die Rechnungsnummer aus einem früher von der App/dem Tool erzeugten PDF (Titel). */
  async function readInvoiceNumber(buf) {
    try {
      const doc = await PDFDocument.load(buf, { updateMetadata: false, ignoreEncryption: true });
      const t = doc.getTitle() || '';
      const m = t.match(/(?:Invoice|Rechnung)\s+0*(\d+)/i);
      return m ? Number(m[1]) : 0;
    } catch (e) { return 0; }
  }

  window.RAPdf = { buildInvoice, readInvoiceNumber, fmt, dmy, qrDebtor, billLines };
})();
