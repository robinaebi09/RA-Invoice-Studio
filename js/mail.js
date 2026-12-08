/* Abwechslungsreiche E-Mail-Texte. Schreibweise {ihr|du|Sie} wählt je nach Anrede die passende Form. */
(function () {
  const T = { ihr: 0, du: 1, sie: 2 };
  const pick = a => a[Math.floor(Math.random() * a.length)];

  const DJ = {
    subject: [
      'Rechnung {event} {datum}',
      'Rechnung Nr. {nr} – {event}',
      'DJ Fee {event} – Rechnung {nr}',
      'Rechnung Robin Aebi · {event} {datum}',
      '{event} {datum} – meine Rechnung',
    ],
    greet: [
      ['Hallo zäme', 'Hallo {kontakt}', 'Guten Tag'],
      ['Hoi zäme', 'Hoi {kontakt}', 'Grüezi'],
      ['Liebes {firma} Team', 'Hey {kontakt}', 'Sehr geehrte Damen und Herren'],
      ['Hallo {firma} Team', 'Lieber {kontakt}', 'Guten Tag'],
    ],
    thanks: [
      '{Merci nochmals|Merci nochmals|Vielen Dank nochmals} für den Gig am {datum} – hat mega Spass gemacht!',
      '{Danke euch|Danke dir|Vielen Dank} für den schönen Abend bei {event}, war ein richtig cooles Set.',
      'Nochmals vielen Dank für die Einladung an {event} am {datum}.',
      '{Ich hoffe, ihr habt euch gut vom {event} erholt – danke nochmals fürs Booking!|Ich hoffe, du hast dich gut vom {event} erholt – danke nochmals fürs Booking!|Herzlichen Dank nochmals für das Booking an {event}.}',
      'Was für eine Nacht am {datum} – {danke euch|danke dir|herzlichen Dank} nochmals für das Vertrauen!',
      'Ich habe den Abend bei {event} sehr genossen, {merci euch|merci dir|vielen Dank} für die Organisation.',
    ],
    invoice: [
      'Im Anhang {findet ihr|findest du|finden Sie} meine Rechnung Nr. {nr} über CHF {betrag}.',
      'Anbei {schicke ich euch|schicke ich dir|sende ich Ihnen} die Rechnung ({nr}) über CHF {betrag}.',
      'Wie besprochen {sende ich euch|sende ich dir|erhalten Sie} hiermit die Rechnung über CHF {betrag}.',
      'Hier noch die Rechnung zum Gig: CHF {betrag}, Rechnung Nr. {nr} – {findet ihr|findest du|finden Sie} als PDF im Anhang.',
    ],
    pay: [
      'Zahlbar innert {frist} Tagen – den QR-Einzahlungsschein {findet ihr|findest du|finden Sie} auf Seite 2.',
      'Am einfachsten {zahlt ihr|zahlst du|bezahlen Sie} direkt über den QR-Code auf Seite 2 (innert {frist} Tagen).',
      '{Überweist|Überweise|Bitte überweisen Sie} den Betrag {bitte |bitte |}innert {frist} Tagen, gerne direkt per QR-Code auf der zweiten Seite.',
      'Die Zahlungsinfos und der QR-Code sind auf der zweiten Seite. Zahlungsfrist: {frist} Tage.',
    ],
    outro: [
      'Freue mich aufs nächste Mal!',
      '{Meldet euch|Melde dich|Melden Sie sich} gerne, wenn {ihr|du|Sie} wieder jemanden für die Decks {braucht|brauchst|brauchen}.',
      'Bis hoffentlich bald wieder!',
      'Bei Fragen {meldet euch|melde dich|melden Sie sich} jederzeit.',
      '',
    ],
    close: ['Liebe Grüsse', 'Beste Grüsse', 'Herzliche Grüsse', 'Merci & liebe Grüsse', 'Liebe Grüsse und bis bald'],
  };

  const PROD = {
    subject: [
      'Rechnung {nr} – {projekt}',
      'Rechnung {projekt}',
      'Robin Aebi Productions – Rechnung {projekt}',
      '{projekt}: Rechnung Nr. {nr}',
    ],
    greet: DJ.greet,
    thanks: [
      'Vielen Dank für {die Zusammenarbeit|die Zusammenarbeit|die angenehme Zusammenarbeit} bei {projekt}.',
      '{Danke euch|Danke dir|Herzlichen Dank} nochmals für den Auftrag – es hat Spass gemacht, {projekt} umzusetzen.',
      'Ich hoffe, {ihr seid|du bist|Sie sind} mit dem Ergebnis von {projekt} zufrieden – {merci|merci|vielen Dank} für das Vertrauen!',
      'Nochmals {merci|merci|herzlichen Dank} für den spannenden Auftrag {projekt}.',
      'Schön, dass wir {projekt} zusammen realisieren konnten.',
    ],
    invoice: [
      'Im Anhang {findet ihr|findest du|finden Sie} die Rechnung Nr. {nr} über CHF {betrag}.',
      'Anbei {sende ich euch|sende ich dir|erhalten Sie} die Rechnung dazu über total CHF {betrag}.',
      'Wie vereinbart {schicke ich euch|schicke ich dir|sende ich Ihnen} hiermit die Rechnung ({nr}) über CHF {betrag}.',
    ],
    pay: [
      'Zahlbar bis am {faellig} – der QR-Einzahlungsschein ist auf Seite 2.',
      'Die Zahlung ist innert {frist} Tagen fällig ({faellig}). Am einfachsten geht es über den QR-Code auf der zweiten Seite.',
      '{Überweist|Überweise|Bitte überweisen Sie} den Betrag {bitte |bitte |}bis am {faellig} – gerne direkt per QR-Code.',
    ],
    outro: [
      'Ich freue mich auf weitere Projekte mit {euch|dir|Ihnen}.',
      'Bei Fragen zur Rechnung {meldet euch|melde dich|melden Sie sich} jederzeit.',
      'Für weitere Shootings oder Content {bin ich jederzeit für euch da|bin ich jederzeit für dich da|stehe ich Ihnen jederzeit gerne zur Verfügung}.',
      '',
    ],
    close: ['Beste Grüsse', 'Liebe Grüsse', 'Herzliche Grüsse', 'Freundliche Grüsse', 'Beste Grüsse und bis bald'],
  };

  const RABATT = [
    'Der vereinbarte Rabatt von {rabattPct} (– CHF {rabattChf}) ist bereits abgezogen.',
    'Wie besprochen {habe ich euch|habe ich dir|erhalten Sie} {rabattPct} Rabatt ({habt ihr|hast du|haben Sie} CHF {rabattChf} gespart).',
    'Den Rabatt von {rabattPct} (CHF {rabattChf}) habe ich direkt in der Rechnung abgezogen.',
    '{Ihr bekommt|Du bekommst|Sie erhalten} wie abgemacht {rabattPct} Rabatt – das sind CHF {rabattChf} weniger.',
  ];

  function fill(str, ctx, tone) {
    const i = T[tone] ?? 0;
    // Formen {a|b|c} auflösen (mehrfach, da verschachtelt möglich)
    let s = str, prev;
    do { prev = s; s = s.replace(/\{([^{}]*\|[^{}]*)\}/g, (_, g) => { const p = g.split('|'); return p[Math.min(i, p.length - 1)]; }); } while (s !== prev);
    return s.replace(/\{(\w+)\}/g, (_, k) => ctx[k] ?? '');
  }

  function greeting(pool, ctx, tone) {
    const g = pool[Math.floor(Math.random() * pool.length)];
    let opts = tone === 'sie' ? [g[2]] : (tone === 'du' ? [g[1]] : [g[0]]);
    // Variante mit Kontakt nur, wenn vorhanden; sonst neutral
    let s = opts[0];
    if (/\{kontakt\}/.test(s) && !ctx.kontakt) s = tone === 'sie' ? 'Guten Tag' : (ctx.firma ? 'Hallo {firma} Team' : 'Hallo zäme');
    if (/\{firma\}/.test(s) && !ctx.firma) s = tone === 'sie' ? 'Guten Tag' : 'Hallo zäme';
    if (/^Lieber /.test(s) && ctx.kontakt && /a$/i.test(ctx.kontakt.trim())) s = s.replace('Lieber', 'Liebe');
    return fill(s, ctx, tone);
  }

  let lastKey = {};
  function compose(company, ctx, tone, signer) {
    const P = company === 'dj' ? DJ : PROD;
    let key, out;
    for (let tries = 0; tries < 8; tries++) {
      const parts = { s: pick(P.subject), t: pick(P.thanks), i: pick(P.invoice), p: pick(P.pay), o: pick(P.outro), c: pick(P.close) };
      key = Object.values(parts).join('#');
      out = parts;
      if (key !== lastKey[company]) break;
    }
    lastKey[company] = key;
    const body = [
      greeting(P.greet, ctx, tone) + (Math.random() < .5 ? ',' : ''),
      '',
      fill(out.t, ctx, tone) + ' ' + fill(out.i, ctx, tone) + (ctx.rabattPct ? ' ' + fill(pick(RABATT), ctx, tone) : ''),
      fill(out.p, ctx, tone),
      out.o ? '\n' + fill(out.o, ctx, tone) : '',
      '',
      fill(out.c, ctx, tone),
      signer,
    ].join('\n').replace(/\n{3,}/g, '\n\n').replace(/ ,/g, ',');
    return { subject: fill(out.s, ctx, tone), body };
  }

  window.RAMail = { compose };
})();
