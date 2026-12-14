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

const opt = (id, group, label, positive) => ({ id, group, label, positive, hidden: false });

export const EFFECT_OPTIONS = [
  opt('konz-gut', 'konzentration', 'Gute Konzentration', true),
  opt('konz-anfangen', 'konzentration', 'Kann Aufgaben anfangen', true),
  opt('konz-hyperfokus', 'konzentration', 'Hyperfokus', true),
  opt('konz-unkonz', 'konzentration', 'Unkonzentriert', false),
  opt('konz-hyper-unwichtig', 'konzentration', 'Hyperfokus auf Unwichtiges', false),

  opt('org-prio', 'organisation', 'Gute Priorisierung', true),
  opt('org-ueberblick', 'organisation', 'Überblick', true),
  opt('org-schlecht', 'organisation', 'Schlechte Priorisierung', false),

  opt('stim-euphorie', 'stimmung', 'Euphorie', true),
  opt('stim-gutelaune', 'stimmung', 'Gute Laune', true),
  opt('stim-motiviert', 'stimmung', 'Motiviert', true),
  opt('stim-gereizt', 'stimmung', 'Gereizt', false),
  opt('stim-niedergeschlagen', 'stimmung', 'Niedergeschlagen', false),
  opt('stim-flach', 'stimmung', 'Emotional flach', false),
  opt('stim-verzettelt', 'stimmung', 'Verzettelt', false),

  opt('ruhe-ruhig', 'ruhe', 'Ruhig', true),
  opt('ruhe-ausgeglichen', 'ruhe', 'Ausgeglichen', true),
  opt('ruhe-wach', 'ruhe', 'Wach', true),
  opt('ruhe-unruhe', 'ruhe', 'Innere Unruhe', false),
  opt('ruhe-nervoes', 'ruhe', 'Nervös', false),
  opt('ruhe-muede', 'ruhe', 'Müde/Erschöpft', false),

  opt('soz-leicht', 'sozial', 'Soziale Interaktion leicht', true),
  opt('soz-gespraechig', 'sozial', 'Gesprächig', true),
  opt('soz-erschwert', 'sozial', 'Soziale Interaktion erschwert', false),
  opt('soz-zurueck', 'sozial', 'Zurückgezogen', false),

  opt('phase-einsetzen', 'phase', 'Wirkung setzt ein', true),
  opt('phase-voll', 'phase', 'Volle Wirkung', true),
  opt('phase-nachlassen', 'phase', 'Wirkung lässt nach', false),
  opt('phase-crash', 'phase', 'Crash/Rebound', false),
];

export const SIDE_EFFECT_OPTIONS = [
  { id: 'ne-appetit', label: 'Appetitlosigkeit', positive: false, hidden: false },
  { id: 'ne-schlaf', label: 'Schlafprobleme', positive: false, hidden: false },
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
