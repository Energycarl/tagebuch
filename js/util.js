/*
 * Hilfsfunktionen: Datum und Uhrzeit in LOKALER Zeitzone, HTML-Escaping, IDs.
 *
 * Datumsschlüssel haben das Format "JJJJ-MM-TT" und werden immer aus der
 * lokalen Zeit gebildet (nie toISOString(), das wäre UTC).
 *
 * Ein „Tag" in der App beginnt um 4:00 Uhr. Alles zwischen 0:00 und 3:59
 * zählt noch zum Vortag (z. B. spätes Koffein oder spätes Zubettgehen).
 */

export const DAY_START_HOUR = 4;

export const pad = (n) => String(n).padStart(2, '0');

/** Date -> "JJJJ-MM-TT" (lokale Zeit) */
export function dateKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "JJJJ-MM-TT" -> Date um 12:00 Uhr (Mittag vermeidet Probleme bei Zeitumstellung) */
export function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

/** Der „logische" heutige Tag: vor 4 Uhr morgens ist noch gestern. */
export function logicalToday(now = new Date()) {
  const d = new Date(now);
  d.setHours(d.getHours() - DAY_START_HOUR);
  return dateKey(d);
}

export function addDays(key, n) {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

/** Anzahl Tage zwischen zwei Datumsschlüsseln (b - a) */
export function daysBetween(a, b) {
  return Math.round((parseKey(b) - parseKey(a)) / 86400000);
}

/** Alle Datumsschlüssel von a bis b (inklusive) */
export function dateRange(a, b) {
  const out = [];
  for (let k = a; k <= b; k = addDays(k, 1)) out.push(k);
  return out;
}

/** Aktuelle Uhrzeit als "HH:MM" */
export function nowTime(now = new Date()) {
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

/** "HH:MM" -> Minuten seit Mitternacht */
export function timeToMin(t) {
  if (!t || !/^\d{1,2}:\d{2}/.test(t)) return null;
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

/** Minuten -> "HH:MM" (auch > 24h, wird umgebrochen) */
export function minToTime(min) {
  if (min == null || isNaN(min)) return '';
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** Minuten im „App-Tag": Zeiten vor 4 Uhr werden hinter Mitternacht einsortiert. */
export function dayMin(t) {
  const m = timeToMin(t);
  if (m == null) return null;
  return m < DAY_START_HOUR * 60 ? m + 1440 : m;
}

/** Dauer von a bis b in Minuten, auch über Mitternacht hinweg */
export function diffMin(a, b) {
  const x = timeToMin(a);
  const y = timeToMin(b);
  if (x == null || y == null) return null;
  let d = y - x;
  if (d < 0) d += 1440;
  return d;
}

/** Minuten -> "7:30 h" */
export function fmtDuration(min) {
  if (min == null || isNaN(min)) return '–';
  const m = Math.round(min);
  return `${Math.floor(m / 60)}:${pad(m % 60)} h`;
}

/** Zahl mit deutschem Komma */
export function fmtNum(n, digits = 1) {
  if (n == null || isNaN(n)) return '–';
  return n.toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: digits });
}

export function fmtDate(key, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return parseKey(key).toLocaleDateString('de-DE', opts);
}

/** "14.12.2026" */
export function fmtDateShort(key) {
  return parseKey(key).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Text sicher in HTML einsetzen */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Eindeutige ID */
export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

/** Wert über Pfad wie "sleep.quality" lesen/setzen */
export function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}
export function setPath(obj, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((o, k) => (o[k] ??= {}), obj);
  target[last] = value;
}

export function avg(arr) {
  const v = arr.filter((x) => x != null && !isNaN(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
