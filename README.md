# Tagebuch

Persönliches Tagebuch zur Medikamentenwirkung als Web-App (PWA).
Reines HTML, CSS und JavaScript. Kein Server, kein Tracking. Alle Daten bleiben auf dem Gerät (IndexedDB, notfalls localStorage).

## Ordnerstruktur

```
index.html            Startseite, Navigation, Dialog
manifest.json         PWA-Angaben (Name, Icons, Farben)
sw.js                 Service Worker für den Offline-Betrieb
.nojekyll             sorgt dafür, dass GitHub Pages alle Dateien unverändert ausliefert
css/style.css         Gestaltung (hell/dunkel, iPhone-Abstände)
icons/                App-Icons
js/app.js             Start, Tabs, Datumswähler
js/store.js           Speichern, Laden, Datenformat-Version, Export/Import
js/defaults.js        Standard-Optionen, Koffeinwerte
js/stats.js           Auswertungen
js/ui.js              Dialog, Hinweise, Chips, Datei teilen, Kopieren
js/util.js            Datum/Uhrzeit (lokale Zeit, Tag beginnt um 4 Uhr)
js/views/*.js         die vier Tabs (Heute, To-dos, Verlauf, Einstellungen)
```

## Veröffentlichen auf GitHub Pages

1. Konto auf https://github.com anlegen (kostenlos), falls noch keins vorhanden.
2. Oben rechts auf **+** → **New repository**.
3. Name eintragen, z. B. `tagebuch`. **Public** auswählen (GitHub Pages ist für private Repos nur im Bezahlplan verfügbar; öffentlich ist nur der Code, deine Daten nicht).
4. **Create repository** antippen.
5. Auf der neuen Seite den Link **uploading an existing file** anklicken.
6. Alle Dateien und Ordner aus diesem Projekt in das Fenster ziehen (`index.html`, `manifest.json`, `sw.js`, `.nojekyll`, `README.md` und die Ordner `css`, `icons`, `js`).
   Hinweis: Der Mac blendet `.nojekyll` im Finder aus. Mit `Cmd + Shift + .` sichtbar machen. Fehlt die Datei, funktioniert die App trotzdem.
7. Unten **Commit changes** klicken.
8. Im Repository auf **Settings** → links **Pages**.
9. Bei **Source** „Deploy from a branch“ wählen, bei **Branch** `main` und `/ (root)`, dann **Save**.
10. 1–2 Minuten warten, Seite neu laden. Oben steht dann die Adresse, z. B. `https://deinname.github.io/tagebuch/`.

## Auf dem iPhone installieren

1. Die Adresse in **Safari** öffnen (nicht Chrome, nur Safari kann installieren).
2. Unten auf **Teilen** (Quadrat mit Pfeil) tippen.
3. **Zum Home-Bildschirm** wählen, dann **Hinzufügen**.
4. Die App ab jetzt nur noch über das neue Icon öffnen. Sie läuft dann im Vollbild und offline.

Wichtig: Die Daten der Home-Bildschirm-App sind getrennt von den Daten in Safari. Immer über das Icon arbeiten.

## Datensicherung

Einstellungen → **Export JSON** → im Teilen-Menü **In Dateien sichern** (z. B. iCloud Drive).
Die App erinnert dich, wenn der letzte Export länger als 14 Tage her ist.
Wird die App gelöscht, sind die Daten auf dem Gerät weg. Nur ein Export rettet sie.

## Update einspielen

1. Geänderte Dateien in GitHub hochladen (wie oben, Schritt 5–7).
2. In `sw.js` die Zeile `const CACHE_VERSION = 'v1';` hochzählen (`'v2'`, `'v3'` …) und ebenfalls hochladen.
3. Auf dem iPhone die App ganz schließen (App-Umschalter, nach oben wischen) und zweimal neu öffnen.

Die Daten bleiben bei Updates erhalten. Das Datenformat hat eine Versionsnummer (`SCHEMA_VERSION` in `js/store.js`). Ändert sich das Format, kommt in `MIGRATIONS` eine Umwandlung dazu.

## Lokal ausprobieren (optional)

Im Projektordner im Terminal:

```bash
python3 -m http.server 8000
```

Dann im Browser `http://localhost:8000` öffnen.
