/*
 * Datenhaltung.
 *
 * Speicher: IndexedDB (ein Objektspeicher „kv" mit Schlüssel/Wert).
 * Falls IndexedDB nicht verfügbar ist: localStorage mit gleichen Schlüsseln.
 *
 * Schlüssel:
 *   "meta"            – Schema-Version, letzter Export, Erstnutzung …
 *   "settings"        – Standarddosis, Koffeinwerte, Optionslisten
 *   "todos"           – alle Aufgaben (Liste „Allgemein" und tagesgebundene)
 *   "day:JJJJ-MM-TT"  – alle Einträge eines Tages
 *
 * Jede Änderung markiert den betroffenen Schlüssel als „dirty"; nach 250 ms
 * (und sofort beim Verlassen der App) wird gespeichert.
 *
 * Versionierung: SCHEMA_VERSION wird mitgespeichert. Ändert sich das Format
 * in einem späteren Update, kommt eine Funktion in MIGRATIONS dazu, die alte
 * Daten Schritt für Schritt ins neue Format überführt.
 */
import { DEFAULT_SETTINGS, MID_OPTIONS_V2, HIDDEN_V2, TONES } from './defaults.js';
import { uid, logicalToday } from './util.js';

export const SCHEMA_VERSION = 2;
const DB_NAME = 'tagebuch';
const STORE = 'kv';
const LS_PREFIX = 'tagebuch:';

/**
 * Migrationen: Schlüssel = Zielversion. Jede Funktion bekommt die Daten im
 * Format der Vorversion und gibt sie im neuen Format zurück.
 */
const MIGRATIONS = {
  // v1 -> v2: positiv/negativ wird zu tone (pos/mid/neg), neue „mittel"-Optionen,
  // einige Optionen ausgeblendet, Nebenwirkungen standardmäßig aus, To-dos mit Reihenfolge.
  2: (data) => {
    const s = data.settings;
    if (s && typeof s === 'object') {
      const toTone = (o) => {
        if (!o.tone) o.tone = o.positive ? 'pos' : 'neg';
        delete o.positive;
      };
      (s.effectOptions || []).forEach(toTone);
      (s.sideEffectOptions || []).forEach(toTone);
      if (Array.isArray(s.effectOptions)) {
        s.effectOptions.forEach((o) => { if (HIDDEN_V2.includes(o.id)) o.hidden = true; });
        for (const m of MID_OPTIONS_V2) {
          if (!s.effectOptions.some((o) => o.id === m.id)) s.effectOptions.push({ ...m });
        }
      }
      if (s.showSideEffects === undefined) s.showSideEffects = false;
    }
    if (Array.isArray(data.todos)) {
      [...data.todos].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).forEach((t, i) => { if (t.order == null) t.order = i; });
    }
    return data;
  },
};

export const state = { meta: null, settings: null, todos: [], days: {} };
let backend = null;
const dirty = new Set();
let timer = null;
let onError = () => {};

/* ---------------- Speicher-Backends ---------------- */

function idbBackend() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis) || !indexedDB) return reject(new Error('IndexedDB fehlt'));
    let req;
    try { req = indexedDB.open(DB_NAME, 1); } catch (e) { return reject(e); }
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB blockiert'));
    req.onsuccess = () => {
      const db = req.result;
      const run = (mode, fn) => new Promise((res, rej) => {
        const tx = db.transaction(STORE, mode);
        fn(tx.objectStore(STORE));
        tx.oncomplete = () => res();
        tx.onerror = () => rej(tx.error);
        tx.onabort = () => rej(tx.error);
      });
      resolve({
        name: 'IndexedDB',
        getAll: () => new Promise((res, rej) => {
          const out = {};
          const cur = db.transaction(STORE, 'readonly').objectStore(STORE).openCursor();
          cur.onsuccess = () => {
            const c = cur.result;
            if (c) { out[c.key] = c.value; c.continue(); } else res(out);
          };
          cur.onerror = () => rej(cur.error);
        }),
        setMany: (entries) => run('readwrite', (s) => {
          for (const [k, v] of entries) v === undefined ? s.delete(k) : s.put(v, k);
        }),
        clear: () => run('readwrite', (s) => s.clear()),
      });
    };
  });
}

function lsBackend() {
  return {
    name: 'localStorage',
    async getAll() {
      const out = {};
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k.startsWith(LS_PREFIX)) {
          try { out[k.slice(LS_PREFIX.length)] = JSON.parse(localStorage.getItem(k)); } catch { /* defekten Eintrag überspringen */ }
        }
      }
      return out;
    },
    async setMany(entries) {
      for (const [k, v] of entries) {
        if (v === undefined) localStorage.removeItem(LS_PREFIX + k);
        else localStorage.setItem(LS_PREFIX + k, JSON.stringify(v));
      }
    },
    async clear() {
      Object.keys(localStorage).filter((k) => k.startsWith(LS_PREFIX)).forEach((k) => localStorage.removeItem(k));
    },
  };
}

export const backendName = () => backend?.name ?? '–';

/* ---------------- Datenmodell ---------------- */

const arr = (x) => (Array.isArray(x) ? x : []);
const clone = (x) => JSON.parse(JSON.stringify(x));

/** Leerer Tag – das vollständige Tagesformat */
export function emptyDay(date) {
  return {
    date,
    intake: { time: '', dose: null, skipped: false },   // Einnahme
    onset: '',                                         // „Wirkung spürbar"
    wearoff: '',                                       // „Wirkung lässt nach"
    checkins: [],                                      // {id, time, effects[], strength, note}
    sideEffects: [],                                   // Options-IDs
    sleep: { bed: '', wake: '', quality: null },       // vergangene Nacht
    water: 0,                                          // Gläser
    factors: { stress: null, sport: null, alcohol: null },
    note: '',
    meals: [],                                         // {id, time, type, desc, kcal, protein, carbs, fat}
    appetite: null,                                    // kein | wenig | normal | viel
    caffeine: [],                                      // {id, time, typeId, name, mg}
  };
}

/** Ergänzt fehlende Felder (z. B. aus älteren Versionen). Unbekannte Felder bleiben erhalten. */
function normalizeDay(d, date) {
  const e = emptyDay(date);
  d = d && typeof d === 'object' ? d : {};
  return {
    ...e,
    ...d,
    date,
    intake: { ...e.intake, ...d.intake },
    sleep: { ...e.sleep, ...d.sleep },
    factors: { ...e.factors, ...d.factors },
    checkins: arr(d.checkins).map((c) => ({ time: '', effects: [], strength: null, note: '', eaten: null, drank: null, ...c, id: c.id || uid(), effects: arr(c.effects) })),
    sideEffects: arr(d.sideEffects),
    meals: arr(d.meals).map((m) => ({ ...m, id: m.id || uid() })),
    caffeine: arr(d.caffeine).map((c) => ({ ...c, id: c.id || uid() })),
    water: Number(d.water) || 0,
  };
}

/** Hat der Tag irgendeinen Inhalt? Leere Tage werden nicht gespeichert. */
export function hasContent(d) {
  if (!d) return false;
  return !!(d.intake.time || d.intake.dose != null || d.intake.skipped || d.onset || d.wearoff ||
    d.checkins.length || d.sideEffects.length || d.sleep.bed || d.sleep.wake || d.sleep.quality != null ||
    d.water || d.factors.stress != null || d.factors.sport != null || d.factors.alcohol != null ||
    (d.note && d.note.trim()) || d.meals.length || d.appetite || d.caffeine.length);
}

function normalizeTodo(t) {
  return {
    id: t.id || uid(),
    title: String(t.title ?? ''),
    prio: ['high', 'mid', 'low'].includes(t.prio) ? t.prio : 'mid',
    note: String(t.note ?? ''),
    done: !!t.done,
    list: t.list === 'day' ? 'day' : 'general',
    date: t.date || null,
    createdAt: t.createdAt || Date.now(),
    order: Number.isFinite(t.order) ? t.order : (t.createdAt || 0),
    ...(t.carryDeclined ? { carryDeclined: true } : {}),
  };
}

/** Ergänzt Einstellungen um neue Standardwerte, ohne eigene Änderungen zu überschreiben. */
function normalizeSettings(s) {
  const d = clone(DEFAULT_SETTINGS);
  if (!s || typeof s !== 'object') return d;
  const out = { ...d, ...s };
  out.defaultDose = Number(s.defaultDose) > 0 ? Number(s.defaultDose) : d.defaultDose;
  out.caffeineTypes = Array.isArray(s.caffeineTypes) ? s.caffeineTypes : d.caffeineTypes;
  out.effectGroups = Array.isArray(s.effectGroups) ? s.effectGroups : d.effectGroups;
  // fehlende Standardgruppen ergänzen
  for (const g of d.effectGroups) if (!out.effectGroups.some((x) => x.id === g.id)) out.effectGroups.push(g);
  out.effectOptions = Array.isArray(s.effectOptions) ? s.effectOptions : d.effectOptions;
  out.sideEffectOptions = Array.isArray(s.sideEffectOptions) ? s.sideEffectOptions : d.sideEffectOptions;
  for (const o of [...out.effectOptions, ...out.sideEffectOptions]) {
    if (!TONES.includes(o.tone)) o.tone = o.positive ? 'pos' : 'neg';
  }
  out.showSideEffects = !!s.showSideEffects;
  return out;
}

/**
 * Bringt einen Datenbestand (aus Speicher oder Import) auf das aktuelle Format.
 * Wirft einen Fehler, wenn die Daten aus einer neueren App-Version stammen.
 */
export function migrate(input) {
  let data = clone(input || {});
  let v = Number(data.schemaVersion) || 1;
  if (v > SCHEMA_VERSION) throw new Error(`Die Daten stammen aus einer neueren App-Version (Format ${v}). Bitte App aktualisieren.`);
  while (v < SCHEMA_VERSION) {
    v += 1;
    data = MIGRATIONS[v](data);
  }
  const days = {};
  for (const [k, d] of Object.entries(data.days || {})) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(k)) days[k] = normalizeDay(d, k);
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    meta: { lastExport: null, carryPromptFor: null, createdAt: Date.now(), ...(data.meta || {}), schemaVersion: SCHEMA_VERSION },
    settings: normalizeSettings(data.settings),
    todos: arr(data.todos).map(normalizeTodo),
    days,
  };
}

/* ---------------- Laden & Speichern ---------------- */

export async function init({ onSaveError } = {}) {
  if (onSaveError) onError = onSaveError;
  try {
    backend = await idbBackend();
    await backend.setMany([['_probe', 1]]);   // Test-Schreibvorgang (z. B. privater Modus)
  } catch (e) {
    console.warn('IndexedDB nicht nutzbar, nutze localStorage:', e);
    backend = lsBackend();
  }
  const raw = await backend.getAll();
  const days = {};
  for (const k of Object.keys(raw)) if (k.startsWith('day:')) days[k.slice(4)] = raw[k];
  const fresh = !raw.meta;
  const data = migrate({ schemaVersion: raw.meta?.schemaVersion, meta: raw.meta, settings: raw.settings, todos: raw.todos, days });
  Object.assign(state, { meta: data.meta, settings: data.settings, todos: data.todos, days: data.days });
  if (fresh || raw.meta.schemaVersion !== SCHEMA_VERSION) persistAll();

  // Bitte um dauerhaften Speicher (schützt vor automatischem Löschen durch den Browser)
  try { await navigator.storage?.persist?.(); } catch { /* egal */ }
}

function valueFor(key) {
  if (key === 'meta') return state.meta;
  if (key === 'settings') return state.settings;
  if (key === 'todos') return state.todos;
  if (key.startsWith('day:')) {
    const d = state.days[key.slice(4)];
    return hasContent(d) ? d : undefined;   // leere Tage löschen
  }
  return undefined;
}

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(flush, 250);
}

/** Schreibt alle geänderten Schlüssel sofort. */
export async function flush() {
  clearTimeout(timer);
  if (!dirty.size || !backend) return;
  const entries = [...dirty].map((k) => [k, valueFor(k) === undefined ? undefined : clone(valueFor(k))]);
  dirty.clear();
  try {
    await backend.setMany(entries);
  } catch (e) {
    console.error(e);
    entries.forEach(([k]) => dirty.add(k));
    onError(e);
  }
}

export function saveDay(date) { dirty.add('day:' + date); schedule(); }
export function saveTodos() { dirty.add('todos'); schedule(); }
export function saveSettings() { dirty.add('settings'); schedule(); }
export function saveMeta() { dirty.add('meta'); schedule(); }

function persistAll() {
  ['meta', 'settings', 'todos'].forEach((k) => dirty.add(k));
  Object.keys(state.days).forEach((k) => dirty.add('day:' + k));
  schedule();
}

/** Tag holen; existiert er nicht, wird ein leerer Tag im Speicher angelegt. */
export function getDay(date) {
  if (!state.days[date]) state.days[date] = emptyDay(date);
  return state.days[date];
}

/** Alle Tage mit Inhalt, sortiert (neueste zuerst) */
export function contentDays() {
  return Object.keys(state.days).filter((k) => hasContent(state.days[k])).sort().reverse();
}

/* ---------------- Export / Import ---------------- */

export function exportObject() {
  const days = {};
  for (const k of contentDays().reverse()) days[k] = state.days[k];
  return {
    app: 'tagebuch',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    settings: state.settings,
    todos: state.todos,
    days,
  };
}

export function markExported() {
  state.meta.lastExport = Date.now();
  saveMeta();
}

/** Tage seit letztem Export (bzw. seit Erstnutzung, falls nie exportiert) */
export function exportAgeDays() {
  const ref = state.meta.lastExport || state.meta.createdAt || Date.now();
  return Math.floor((Date.now() - ref) / 86400000);
}
export function exportOverdue() {
  return exportAgeDays() > 14 && (contentDays().length > 0 || state.todos.length > 0);
}

/** Prüft eine Import-Datei und liefert die migrierten Daten (ohne zu speichern). */
export function parseImport(obj) {
  if (!obj || typeof obj !== 'object' || (!obj.days && !obj.settings && !obj.todos)) {
    throw new Error('Das ist keine gültige Tagebuch-Datei.');
  }
  return migrate({ schemaVersion: obj.schemaVersion, settings: obj.settings, todos: obj.todos, days: obj.days, meta: {} });
}

const isEmpty = (v) => v === '' || v == null;

function unionById(a, b) {
  const ids = new Set(a.map((x) => x.id));
  return [...a, ...b.filter((x) => !ids.has(x.id))];
}

/** Zwei Tage zusammenführen: Listen vereinigen, leere Felder auffüllen. */
function mergeDay(local, inc) {
  const out = local;
  out.checkins = unionById(local.checkins, inc.checkins);
  out.meals = unionById(local.meals, inc.meals);
  out.caffeine = unionById(local.caffeine, inc.caffeine);
  out.sideEffects = [...new Set([...local.sideEffects, ...inc.sideEffects])];
  for (const p of ['time', 'dose']) if (isEmpty(out.intake[p])) out.intake[p] = inc.intake[p];
  out.intake.skipped = out.intake.skipped || inc.intake.skipped;
  for (const p of ['onset', 'wearoff', 'appetite']) if (isEmpty(out[p])) out[p] = inc[p];
  for (const p of ['bed', 'wake', 'quality']) if (isEmpty(out.sleep[p])) out.sleep[p] = inc.sleep[p];
  for (const p of ['stress', 'sport', 'alcohol']) if (isEmpty(out.factors[p])) out.factors[p] = inc.factors[p];
  out.water = Math.max(local.water, inc.water);
  const a = (local.note || '').trim();
  const b = (inc.note || '').trim();
  if (!a) out.note = inc.note;
  else if (b && !a.includes(b)) out.note = `${a}\n\n${b}`;
  return out;
}

/** Import anwenden. mode: "replace" oder "merge" */
export async function applyImport(data, mode) {
  if (mode === 'replace') {
    state.settings = data.settings;
    state.todos = data.todos;
    state.days = data.days;
    await backend.clear();
  } else {
    const s = state.settings;
    s.effectGroups = unionById(s.effectGroups, data.settings.effectGroups);
    s.effectOptions = unionById(s.effectOptions, data.settings.effectOptions);
    s.sideEffectOptions = unionById(s.sideEffectOptions, data.settings.sideEffectOptions);
    s.caffeineTypes = unionById(s.caffeineTypes, data.settings.caffeineTypes);
    state.todos = unionById(state.todos, data.todos);
    for (const [k, d] of Object.entries(data.days)) {
      state.days[k] = state.days[k] ? mergeDay(state.days[k], d) : d;
    }
  }
  persistAll();
  await flush();
}

/** Alles löschen und mit Standardwerten neu beginnen. */
export async function clearAll() {
  await backend.clear();
  const data = migrate({});
  Object.assign(state, { meta: data.meta, settings: data.settings, todos: data.todos, days: {} });
  state.meta.carryPromptFor = logicalToday();
  persistAll();
  await flush();
}

/* ---------------- Nachschlagen ---------------- */

export function effectOption(id) {
  return state.settings.effectOptions.find((o) => o.id === id);
}
export function sideOption(id) {
  return state.settings.sideEffectOptions.find((o) => o.id === id);
}
export function optionLabel(id) {
  const o = effectOption(id) || sideOption(id);
  return o ? (o.label || '(ohne Namen)') : id;
}
