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

**Netlify mit GitHub** (empfohlen): Repository in Netlify importieren. `netlify.toml` enthält bereits Build-Befehl und Ausgabeordner, danach wird jeder Push automatisch veröffentlicht.

Updates: neu bauen und hochladen. Die App aktualisiert sich beim nächsten Öffnen selbst. Deine Daten bleiben erhalten.

## Backup

Einstellungen (⚙︎ auf „Heute“) → **Backup erstellen** → „In Dateien sichern“ (z.B. iCloud Drive). Die App erinnert dich, wenn das letzte Backup älter als 7 Tage ist.

## Noten importieren

Lehre → **Importieren**:
- **CSV/Excel**: Spalten Fach, Datum, Note, Gewichtung, Titel, Semester (eine Vorlage gibt es in der App). Die Spalten ordnest du in der Vorschau zu.
- **Text einfügen**: z.B. aus dem Schulportal kopieren. Erkannt werden Zeilen wie `12.03.2026  Mathematik  Prüfung  5.5` oder eine Fach-Überschrift mit Notenzeilen darunter.

Unbekannte Fächer werden automatisch angelegt, Duplikate übersprungen.

## Synchronisation (Supabase)

Mit Supabase (kostenlos) werden die Daten zwischen iPhone und PC automatisch abgeglichen: beim Öffnen, nach jeder Änderung und jede Minute. Offline geht nichts verloren, die Änderungen werden später hochgeladen. Bei Konflikten gewinnt die neuere Änderung.

Einrichtung (einmalig):
1. Auf https://supabase.com ein Konto und ein neues Projekt anlegen (Region z.B. Frankfurt/Zürich).
2. **SQL Editor → New query**: den Inhalt von `supabase/schema.sql` einfügen und **Run** klicken.
3. **Authentication → Sign In / Providers → Email**: „Confirm email“ ausschalten (einfacher, da nur du die App nutzt). Alternativ unter **Authentication → URL Configuration** die Netlify-Adresse als Site URL eintragen.
4. **Project Settings → API Keys**: die Project URL und den *publishable/anon* Key in eine Datei `.env` eintragen (Vorlage: `.env.example`). Diese Schlüssel sind öffentlich gedacht. Den Zugriff schützt die Row Level Security, deshalb darf `.env` mit ins Repository.
5. Pushen. Netlify baut neu. Danach in der App unter **⚙︎ Einstellungen → Synchronisation** ein Konto erstellen bzw. anmelden, auf jedem Gerät mit demselben Konto.

Den **secret/service_role** Key niemals in die App oder ins Repository packen.

**Echtzeit-Sync:** Änderungen von einem anderen Gerät erscheinen sofort. Für ein bestehendes Supabase-Projekt einmalig `supabase/realtime.sql` im SQL Editor ausführen (bei neuen Projekten ist es schon in `schema.sql`). Ohne diesen Schritt gleicht die App wie bisher jede Minute ab.

## Widget (iPhone)

Web-Apps können auf iOS keine eigenen Widgets haben, deshalb läuft das Widget über die kostenlose App **Scriptable**: Einstellungen → **Home-Bildschirm-Widget** → Einrichten → Script kopieren und den Schritten folgen. Es zeigt die Habits von heute, die heutigen Todos und die nächste Prüfung und braucht ein Sync-Konto.
