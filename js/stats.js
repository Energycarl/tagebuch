/*
 * Auswertungen: Kennzahlen pro Tag und über Zeiträume.
 * Wird vom Verlauf, der Arzt-Zusammenfassung und dem CSV-Export genutzt.
 */
import { state, hasContent } from './store.js';
import { dateRange, diffMin, dayMin, avg } from './util.js';

/** Tatsächliche Dosis des Tages (null, wenn ausgelassen oder nichts erfasst) */
export function doseOf(d) {
  if (d.intake.skipped) return null;
  if (d.intake.dose != null) return d.intake.dose;
  return d.intake.time ? state.settings.defaultDose : null;
}
export const tookDose = (d) => !d.intake.skipped && (!!d.intake.time || d.intake.dose != null);

/** Wirkdauer: „Wirkung spürbar" bis „Wirkung lässt nach" in Minuten */
export const effectDuration = (d) => diffMin(d.onset, d.wearoff);
export const sleepDuration = (d) => diffMin(d.sleep.bed, d.sleep.wake);
export const caffeineTotal = (d) => d.caffeine.reduce((sum, c) => sum + (Number(c.mg) || 0), 0);

/** Uhrzeit des letzten Koffeins (Einträge nach Mitternacht zählen als später) */
export function lastCaffeine(d) {
  let best = null;
  for (const c of d.caffeine) if (c.time && (best == null || dayMin(c.time) > dayMin(best))) best = c.time;
  return best;
}

/** Häufigste Wirkungen eines Tages: [[id, anzahl], …] */
export function topEffects(d, n = 3) {
  const m = new Map();
  for (const ci of d.checkins) for (const id of ci.effects) m.set(id, (m.get(id) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

export const sortedByTime = (list) => [...list].sort((a, b) => (dayMin(a.time) ?? 9999) - (dayMin(b.time) ?? 9999));

const countMap = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]);

/** Kennzahlen für einen Zeitraum (from/to inklusive) */
export function periodStats(from, to) {
  const keys = dateRange(from, to);
  const days = keys.map((k) => state.days[k]).filter(hasContent);

  const effects = new Map();
  const sides = new Map();
  const doses = new Map();
  const appetite = new Map();
  const eaten = { ja: 0, etwas: 0, nein: 0 };
  const drank = { ja: 0, etwas: 0, nein: 0 };
  let checkins = 0;
  const strengths = [];
  for (const d of days) {
    for (const ci of d.checkins) {
      checkins++;
      if (ci.strength != null) strengths.push(ci.strength);
      if (ci.eaten in eaten) eaten[ci.eaten]++;
      if (ci.drank in drank) drank[ci.drank]++;
      for (const id of ci.effects) effects.set(id, (effects.get(id) || 0) + 1);
    }
    for (const id of d.sideEffects) sides.set(id, (sides.get(id) || 0) + 1);
    const dose = doseOf(d);
    if (dose != null) doses.set(dose, (doses.get(dose) || 0) + 1);
    if (d.appetite) appetite.set(d.appetite, (appetite.get(d.appetite) || 0) + 1);
  }

  const durations = days.map(effectDuration).filter((x) => x != null);
  const sleeps = days.map(sleepDuration).filter((x) => x != null);
  const intakeTimes = days.filter((d) => tookDose(d) && d.intake.time).map((d) => dayMin(d.intake.time));
  const caffeineDays = days.filter((d) => d.caffeine.length);

  return {
    from, to,
    totalDays: keys.length,
    dataDays: days.length,
    days,
    taken: days.filter(tookDose).length,
    skipped: days.filter((d) => d.intake.skipped).length,
    doses: countMap(doses),
    intakeAvg: avg(intakeTimes),
    intakeMin: intakeTimes.length ? Math.min(...intakeTimes) : null,
    intakeMax: intakeTimes.length ? Math.max(...intakeTimes) : null,
    onsetAfterIntake: avg(days.map((d) => (tookDose(d) ? diffMin(d.intake.time, d.onset) : null))),
    durationAvg: avg(durations),
    durationN: durations.length,
    checkins,
    strengthAvg: avg(strengths),
    effects: countMap(effects),
    sides: countMap(sides),
    sleepAvg: avg(sleeps),
    sleepN: sleeps.length,
    sleepQualityAvg: avg(days.map((d) => d.sleep.quality)),
    caffeinePerDay: keys.map((k) => ({ date: k, mg: state.days[k] ? caffeineTotal(state.days[k]) : 0 })),
    caffeineAvg: avg(caffeineDays.map(caffeineTotal)),
    caffeineDays: caffeineDays.length,
    lastCaffeineAvg: avg(caffeineDays.map((d) => dayMin(lastCaffeine(d)))),
    appetite: countMap(appetite),
    eaten,
    drank,
    stressAvg: avg(days.map((d) => d.factors.stress)),
    sportDays: days.filter((d) => d.factors.sport === true).length,
    alcoholDays: days.filter((d) => d.factors.alcohol === true).length,
    waterAvg: avg(days.filter((d) => d.water).map((d) => d.water)),
  };
}
