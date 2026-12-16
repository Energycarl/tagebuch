/*
 * Standardwerte: Optionslisten, Koffeingehalte, Beschriftungen.
 * Die IDs sind dauerhaft – Einträge speichern nur IDs, damit Umbenennen
 * in den Einstellungen alte Einträge nicht kaputt macht.
 */

export const EFFECT_GROUPS = [
  { id: 'konzentration', label: 'Konzentration' },
  { id: 'organisation', label: 'Organisation' },
  { id: 'stimmung', label: 'Stimmung' },
  { id: 'ruhe', label: 'Ruhe/Energie' },
  { id: 'sozial', label: 'Sozial' },
  { id: 'phase', label: 'Phase' },
];

/*
 * tone: "pos" (grün), "mid" (gelb, mittel) oder "neg" (rot).
 * hidden: true = wird bei neuen Check-ins nicht angeboten, bleibt aber in
 * alten Einträgen lesbar. Die Phasen „setzt ein"/„lässt nach" werden
 * automatisch über die Knöpfe im Wirkverlauf gesetzt.
 */
const opt = (id, group, label, tone, hidden = false) => ({ id, group, label, tone, hidden });

export const EFFECT_OPTIONS = [
  opt('konz-gut', 'konzentration', 'Gute Konzentration', 'pos'),
  opt('konz-anfangen', 'konzentration', 'Kann Aufgaben anfangen', 'pos'),
  opt('konz-mittel', 'konzentration', 'Mittlere Konzentration', 'mid'),
  opt('konz-unkonz', 'konzentration', 'Unkonzentriert', 'neg'),
  opt('konz-hyper-unwichtig', 'konzentration', 'Hyperfokus auf Unwichtiges', 'neg'),

  opt('org-prio', 'organisation', 'Gute Priorisierung', 'pos'),
  opt('org-mittel', 'organisation', 'Mittlere Priorisierung', 'mid'),
  opt('org-schlecht', 'organisation', 'Schlechte Priorisierung', 'neg'),

  opt('stim-euphorie', 'stimmung', 'Euphorie', 'pos'),
  opt('stim-motiviert', 'stimmung', 'Motiviert', 'pos'),
  opt('stim-neutral', 'stimmung', 'Stimmung neutral', 'mid'),
  opt('stim-flach', 'stimmung', 'Emotional flach', 'neg'),
  opt('stim-verzettelt', 'stimmung', 'Verzettelt', 'neg'),

  opt('ruhe-ruhig', 'ruhe', 'Ruhig', 'pos'),
  opt('ruhe-ausgeglichen', 'ruhe', 'Ausgeglichen', 'pos'),
  opt('ruhe-wach', 'ruhe', 'Wach', 'pos'),
  opt('ruhe-muede', 'ruhe', 'Müde/Erschöpft', 'neg'),

  opt('soz-leicht', 'sozial', 'Soziale Interaktion leicht', 'pos'),
  opt('soz-mittel', 'sozial', 'Soziale Interaktion mittel', 'mid'),
  opt('soz-erschwert', 'sozial', 'Soziale Interaktion erschwert', 'neg'),
  opt('soz-zurueck', 'sozial', 'Zurückgezogen', 'neg'),

  opt('phase-einsetzen', 'phase', 'Wirkung setzt ein', 'pos', true),
  opt('phase-voll', 'phase', 'Volle Wirkung', 'pos'),
  opt('phase-nachlassen', 'phase', 'Wirkung lässt nach', 'neg', true),
  opt('phase-crash', 'phase', 'Crash/Rebound', 'neg'),
];

/** Mittlere Optionen, die mit Datenformat v2 dazukamen (für die Umwandlung alter Daten) */
export const MID_OPTIONS_V2 = EFFECT_OPTIONS.filter((o) => o.tone === 'mid');
/** Mit v2 ausgeblendete Optionen */
export const HIDDEN_V2 = ['ruhe-nervoes', 'konz-hyperfokus', 'org-ueberblick', 'stim-gutelaune', 'stim-gereizt',
  'stim-niedergeschlagen', 'ruhe-unruhe', 'soz-gespraechig', 'phase-einsetzen', 'phase-nachlassen'];

export const TONES = ['pos', 'mid', 'neg'];
export const TONE_RANK = { pos: 0, mid: 1, neg: 2 };
export const TONE_LABEL = { pos: 'positiv', mid: 'mittel', neg: 'negativ' };

/** Antworten für „Genug gegessen/getrunken" im Check-in */
export const BODY_SCALE = [['ja', 'Ja'], ['etwas', 'Etwas'], ['nein', 'Nein']];

export const SIDE_EFFECT_OPTIONS = [
  { id: 'ne-appetit', label: 'Appetitlosigkeit', tone: 'neg', hidden: false },
  { id: 'ne-schlaf', label: 'Schlafprobleme', tone: 'neg', hidden: false },
];

// Richtwerte in mg pro üblicher Portion
export const CAFFEINE_TYPES = [
  { id: 'kaffee', name: 'Kaffee', mg: 90 },
  { id: 'espresso', name: 'Espresso', mg: 65 },
  { id: 'energy', name: 'Energy Drink', mg: 80 },
  { id: 'mate', name: 'Mate', mg: 100 },
  { id: 'cola', name: 'Cola', mg: 35 },
  { id: 'schwarztee', name: 'Schwarzer Tee', mg: 45 },
  { id: 'gruentee', name: 'Grüner Tee', mg: 30 },
];

export const DEFAULT_SETTINGS = {
  defaultDose: 30,
  caffeineTypes: CAFFEINE_TYPES,
  effectGroups: EFFECT_GROUPS,
  effectOptions: EFFECT_OPTIONS,
  sideEffectOptions: SIDE_EFFECT_OPTIONS,
  showSideEffects: false,   // Bereich „Nebenwirkungen" auf „Heute" anzeigen
};

export const MEAL_TYPES = [
  ['fruehstueck', 'Frühstück'],
  ['mittag', 'Mittag'],
  ['abend', 'Abend'],
  ['snack', 'Snack'],
];

export const APPETITE = [
  ['kein', 'kein'],
  ['wenig', 'wenig'],
  ['normal', 'normal'],
  ['viel', 'viel'],
];

export const PRIOS = [
  ['high', 'hoch'],
  ['mid', 'mittel'],
  ['low', 'niedrig'],
];
export const PRIO_RANK = { high: 0, mid: 1, low: 2 };
