# LifeOS

Persönliche Tracking-App (PWA) fürs iPhone: Habits mit 90-Tage-Raster, Tageslog für Projekte & Ideen, Noten & Lernziele der Lehre (Schweiz, 1–6) sowie Wochen- und Monatsrückblicke. Alle Daten bleiben lokal auf dem Gerät (IndexedDB).

## Entwickeln

```bash
npm install
npm run dev -- --host   # dann auf dem iPhone http://<PC-IP>:5173 öffnen (gleiches WLAN)
npm test                # Unit-Tests
npm run build           # Produktions-Build nach dist/
```

> Offline-Modus und „Zum Home-Bildschirm“ funktionieren auf dem iPhone nur über **HTTPS**, also nach dem Hosting.

## Aufs iPhone bringen (kostenlos)

**Netlify Drop** (am einfachsten):
1. `npm run build`
2. https://app.netlify.com/drop öffnen und den Ordner `dist` hineinziehen
3. Die URL auf dem iPhone in **Safari** öffnen → Teilen → **Zum Home-Bildschirm**

**GitHub Pages**: Repo pushen und den Inhalt von `dist/` veröffentlichen (z.B. mit einer Pages-Action). Die App nutzt relative Pfade und Hash-Routing, deshalb läuft sie in jedem Unterordner.

Updates: neu bauen und hochladen. Die App aktualisiert sich beim nächsten Öffnen selbst. Deine Daten bleiben erhalten.

## Backup

Einstellungen (⚙︎ auf „Heute“) → **Backup erstellen** → „In Dateien sichern“ (z.B. iCloud Drive). Die App erinnert dich, wenn das letzte Backup älter als 7 Tage ist.

## Noten importieren

Lehre → **Importieren**:
- **CSV/Excel**: Spalten Fach, Datum, Note, Gewichtung, Titel, Semester (eine Vorlage gibt es in der App). Die Spalten ordnest du in der Vorschau zu.
- **Text einfügen**: z.B. aus dem Schulportal kopieren. Erkannt werden Zeilen wie `12.03.2026  Mathematik  Prüfung  5.5` oder eine Fach-Überschrift mit Notenzeilen darunter.

Unbekannte Fächer werden automatisch angelegt, Duplikate übersprungen.
