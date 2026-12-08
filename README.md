# RA Rechnungen – Invoice Studio

Web-App für die Rechnungen von **Robin Aebi (DJ)** und **Robin Aebi Productions**. Sie läuft komplett im Browser, auch offline, und lässt sich als App aufs Handy legen.

- Zwei Tabs: DJ Invoices und Productions. Die PDFs sehen aus wie die bisherigen Excel-Rechnungen, inkl. Swiss QR-Rechnung auf Seite 2.
- Adressbuch mit Autovervollständigung. Pro Kunde merkt sich die App das letzte Event, die Gage bzw. die Positionen.
- Offene Gigs aus `RA GIGS List.xlsx` per Klick übernehmen (am Mac in Chrome).
- Speichert automatisch am richtigen Ort (am Mac in Chrome):
  - DJ: `RA_DJ Finanzen/Rechnungen <Jahr>/RA Invoice <Kunde> <JJJJMMTT>.pdf`
  - Productions: `RA_PRODUCTIONS/2_RECHNUNGEN <Jahr>/<n_KUNDE>/…/<PROJEKT> INVOICE_RA PRODUCTIONS <JJJJMMTT>.pdf`
- E-Mail mit PDF im Anhang, mit jedes Mal anders formuliertem Text (Ihr / Du / Sie).

**Im Code stehen keine persönlichen Daten.** IBANs, AHV-Nummer und Adressen kommen aus der Datei
`RA_ADMINISTRATIV/RA_Rechnungs-App Einstellungen.json` (liegt nur in deiner Dropbox, nicht auf GitHub) und bleiben im Browser des jeweiligen Geräts.

## Auf GitHub Pages veröffentlichen (einmalig, ca. 5 Minuten)

1. Auf github.com einloggen und oben rechts **+ → New repository** wählen.
   Name z.B. `rechnungen`, **Public**, dann **Create repository**.
2. Auf der neuen Seite **„uploading an existing file“** anklicken und den **Inhalt** dieses Ordners hineinziehen (`index.html`, `css`, `js`, `fonts`, `vendor`, `assets`, `manifest.webmanifest`, `sw.js`). Dann **Commit changes**.
3. **Settings → Pages → Branch: `main` / `(root)` → Save.**
   Nach etwa 1 Minute läuft die App unter `https://<dein-github-name>.github.io/rechnungen/`.

Für ein Update: geänderte Dateien wieder hochladen. Die App lädt die neue Version im Hintergrund und zeigt sie beim nächsten Öffnen.

## Einrichten

**Mac (Chrome):**
1. Link öffnen. In der Adressleiste auf das Symbol **„App installieren“** klicken, damit die App ein eigenes Icon im Dock bekommt.
2. **Einstellungs-Datei laden**, also `RA_ADMINISTRATIV/RA_Rechnungs-App Einstellungen.json` auswählen.
3. ⚙︎ Einstellungen → Ordner:
   - DJ: **RA_ADMINISTRATIV** wählen
   - Productions: **iCloud Drive → RA_PRODUCTIONS** wählen
   Chrome fragt danach pro Sitzung einmal nach dem Zugriff; einfach bestätigen.

**iPhone (Safari):**
1. Link öffnen, dann **Teilen → Zum Home-Bildschirm**.
2. App öffnen → **Einstellungs-Datei laden** → in „Dateien“ zu Dropbox → RA_ADMINISTRATIV.
3. Nach dem Erstellen über **Speichern / Teilen → In Dateien sichern** ablegen, oder direkt **Mail mit PDF senden**.

Adressen, die du am Handy neu erfasst, kannst du über ⚙︎ → **Exportieren** sichern und am Mac wieder importieren (und umgekehrt).

## Technik

Statische Seite ohne Build-Schritt. PDF: pdf-lib + fontkit. QR: qrcode-generator. Gigs-Liste: SheetJS (wird erst bei Bedarf geladen).
Schriften: Carlito (Calibri-kompatibel, OFL) und Liberation Sans (Arial-kompatibel, OFL), beide auf Latin-Zeichen reduziert.

## Abschliessen, offen / bezahlt, Buchhaltung

- Nach dem Mail: **„Fertig – Rechnung abschliessen“** → Status *offen*. Unter **Rechnungen** (Knopf oben links, Zahl = offene) auf **✓ Bezahlt** tippen.
- In Chrome am Mac schreibt die App dabei direkt in die Excel-Dateien (nur einzelne Zellen, Formeln/Formatierung bleiben):
  - DJ: `RA GIGS List.xlsx`, Blatt `Bookings <Jahr>`, Zeile per Gig-Datum + Name → Spalte R „Rechnung …“, Spalte O „Gage erhalten“ bei Abweichung.
  - Productions: `…Buchhaltung….xlsx`, Blatt `Aufträge <Jahr>`, bestehende Zeile (Auftraggeber + Projekt) oder erste freie Zeile im Monatsblock → C–K, Zahlungsstatus unbezahlt/bezahlt.
- Vor jeder Änderung: 1 Backup pro Tag in `_Backups Rechnungs-App/`. Ist die Datei in Excel offen (`~$`-Datei), wird nichts geschrieben.
