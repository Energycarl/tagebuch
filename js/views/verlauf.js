/*
 * Tab „Verlauf": Übersicht der letzten 7/30 Tage, Zusammenfassung für den
 * Arzttermin und Liste aller erfassten Tage.
 */
import * as store from '../store.js';
import { esc, addDays, fmtDate, fmtDateShort, fmtDuration, fmtNum, minToTime, dateRange, dateKey } from '../util.js';
import { copyText, toast } from '../ui.js';
import { APPETITE, TONE_LABEL } from '../defaults.js';
import { periodStats, doseOf, effectDuration, sleepDuration, caffeineTotal, topEffects, sortedByTime } from '../stats.js';

let period = 7;
let reportFrom = null;
let reportTo = null;
let reportNotes = true;
let lastReport = '';

export function render(el, ctx) {
  const today = ctx.today;
  reportTo ??= today;
  reportFrom ??= addDays(today, -29);
  const st = periodStats(addDays(today, -(period - 1)), today);
  const days = store.contentDays();

  el.innerHTML = `
    <section class="card">
      <h2>Übersicht</h2>
      <div class="seg tall" role="group" style="margin-bottom:12px">
        ${[7, 30].map((p) => `<button type="button" class="seg-btn${p === period ? ' on' : ''}" data-action="period" data-p="${p}">Letzte ${p} Tage</button>`).join('')}
      </div>
      ${st.dataDays ? statsHtml(st) : '<p class="empty">In diesem Zeitraum gibt es noch keine Einträge.</p>'}
    </section>

    <section class="card">
      <h2>Zusammenfassung für Arzttermin</h2>
      <div class="grid-2">
        <label class="field"><span>Von</span><input type="date" data-report="from" value="${reportFrom}"></label>
        <label class="field"><span>Bis</span><input type="date" data-report="to" value="${reportTo}"></label>
      </div>
      <label class="switch-row"><span>Notizen einschließen</span>
        <input type="checkbox" class="switch" data-report="notes" ${reportNotes ? 'checked' : ''}></label>
      <button type="button" class="btn primary block big" data-action="report" style="margin-top:8px">Erstellen &amp; kopieren</button>
      <div id="report-out" ${lastReport ? '' : 'hidden'}>
        <textarea class="report" readonly rows="14" style="margin-top:10px">${esc(lastReport)}</textarea>
        <p class="hint">Text ist in der Zwischenablage. Du kannst ihn z. B. in Notizen oder eine Nachricht einfügen.</p>
      </div>
    </section>

    <section class="card">
      <h2>Alle Tage <span class="num">${days.length}</span></h2>
      ${days.length ? days.map(dayCard).join('') : '<p class="empty">Noch keine Einträge.</p>'}
    </section>
  `;
}

/* ---------------- Übersicht ---------------- */

function bars(entries, lookup, emptyText) {
  if (!entries.length) return `<p class="empty">${emptyText}</p>`;
  const max = Math.max(...entries.map(([, n]) => n));
  return entries.map(([id, n]) => {
    const o = lookup(id);
    const cls = o ? o.tone : '';
    return `<div class="bar-row"><span class="bar-label">${esc(store.optionLabel(id))}</span>
      <div class="bar-track"><div class="bar ${cls}" style="width:${(n / max) * 100}%"></div></div>
      <span class="bar-val">${n}</span></div>`;
  }).join('');
}

function statsHtml(st) {
  const maxCaf = Math.max(1, ...st.caffeinePerDay.map((c) => c.mg));
  return `
    <div class="kpis">
      <div class="kpi"><div class="k-label">Ø Wirkdauer</div><div class="k-val">${fmtDuration(st.durationAvg)}</div></div>
      <div class="kpi"><div class="k-label">Ø Schlafdauer</div><div class="k-val">${fmtDuration(st.sleepAvg)}</div></div>
      <div class="kpi"><div class="k-label">Ø Schlafqualität</div><div class="k-val">${st.sleepQualityAvg != null ? fmtNum(st.sleepQualityAvg) + ' / 5' : '–'}</div></div>
      <div class="kpi"><div class="k-label">Ø Koffein pro Tag</div><div class="k-val">${st.caffeineAvg != null ? fmtNum(st.caffeineAvg, 0) + ' mg' : '–'}</div></div>
    </div>
    <p class="hint" style="margin:0 0 8px">${st.dataDays} von ${st.totalDays} Tagen erfasst · ${st.taken}× eingenommen${st.skipped ? ` · ${st.skipped}× ausgelassen` : ''} · ${st.checkins} Check-ins</p>

    <div class="sub">Wirkungen (Anzahl in Check-ins)</div>
    ${bars(st.effects, store.effectOption, 'Noch keine Wirkungen gewählt.')}

    ${bodyHtml(st)}

    ${store.state.settings.showSideEffects ? `<div class="sub">Nebenwirkungen (Anzahl Tage)</div>
    ${bars(st.sides, store.sideOption, 'Keine Nebenwirkungen gewählt.')}` : ''}

    <div class="sub">Koffein pro Tag</div>
    <div class="vbars" aria-label="Koffein pro Tag">
      ${st.caffeinePerDay.map((c) => `<div class="vbar${c.mg ? '' : ' zero'}" style="height:${(c.mg / maxCaf) * 100}%" title="${esc(fmtDate(c.date))}: ${c.mg} mg"></div>`).join('')}
    </div>
    <div class="vbars-axis"><span>${esc(fmtDate(st.from, { day: 'numeric', month: 'short' }))}</span><span>max. ${fmtNum(maxCaf, 0)} mg</span><span>${esc(fmtDate(st.to, { day: 'numeric', month: 'short' }))}</span></div>
  `;
}

/** „Genug gegessen/getrunken" als gestapelter Balken (grün/gelb/rot) */
function bodyHtml(st) {
  const row = (label, c) => {
    const n = c.ja + c.etwas + c.nein;
    if (!n) return '';
    const w = (x) => (x / n) * 100;
    return `<div class="bar-row"><span class="bar-label">${label}</span>
      <div class="bar-track" style="display:flex">
        <div class="bar pos" style="width:${w(c.ja)}%;border-radius:0"></div>
        <div class="bar mid" style="width:${w(c.etwas)}%;border-radius:0"></div>
        <div class="bar neg" style="width:${w(c.nein)}%;border-radius:0"></div>
      </div><span class="bar-val">${n}</span></div>
      <p class="hint" style="margin:0 0 6px">Ja ${c.ja} · Etwas ${c.etwas} · Nein ${c.nein}</p>`;
  };
  const html = row('Genug gegessen', st.eaten) + row('Genug getrunken', st.drank);
  return html ? `<div class="sub">Körper (Antworten in Check-ins)</div>${html}` : '';
}

/* ---------------- Tagesliste ---------------- */

function dayCard(key) {
  const d = store.state.days[key];
  const dose = doseOf(d);
  const dur = effectDuration(d);
  const sl = sleepDuration(d);
  const caf = caffeineTotal(d);
  const facts = [
    d.intake.skipped ? '<b>Einnahme ausgelassen</b>' : dose != null ? `<span><b>${fmtNum(dose)} mg</b>${d.intake.time ? ' um ' + esc(d.intake.time) : ''}</span>` : '',
    dur != null ? `<span>Wirkdauer <b>${fmtDuration(dur)}</b></span>` : '',
    caf ? `<span>Koffein <b>${fmtNum(caf, 0)} mg</b></span>` : '',
    sl != null ? `<span>Schlaf <b>${fmtDuration(sl)}</b></span>` : '',
  ].filter(Boolean).join('');
  const top = topEffects(d, 3).map(([id]) => store.optionLabel(id)).join(', ');
  return `<button type="button" class="day-card" data-action="open-day" data-date="${key}">
    <div class="day-head"><span>${esc(fmtDate(key, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))}</span>
      <span class="muted">${d.checkins.length ? d.checkins.length + ' Check-in' + (d.checkins.length > 1 ? 's' : '') : ''}</span></div>
    ${facts ? `<div class="day-facts">${facts}</div>` : ''}
    ${top ? `<div class="day-effects">${esc(top)}</div>` : ''}
  </button>`;
}

/* ---------------- Arzt-Zusammenfassung ---------------- */

export function buildReport(from, to, withNotes) {
  const st = periodStats(from, to);
  const L = [];
  const pct = (n, total) => (total ? ` (${Math.round((n / total) * 100)} %)` : '');
  L.push('TAGEBUCH MEDIKAMENTENWIRKUNG – ZUSAMMENFASSUNG');
  L.push(`Zeitraum: ${fmtDateShort(from)} bis ${fmtDateShort(to)} (${st.totalDays} Tage, davon ${st.dataDays} mit Einträgen)`);
  L.push('');

  L.push('EINNAHME');
  L.push(`- Eingenommen an ${st.taken} Tagen, ausgelassen/vergessen an ${st.skipped} Tagen`);
  if (st.doses.length) L.push(`- Dosis: ${st.doses.map(([mg, n]) => `${fmtNum(Number(mg))} mg (${n}×)`).join(', ')}`);
  if (st.intakeAvg != null) L.push(`- Einnahmezeit: Ø ${minToTime(st.intakeAvg)} Uhr (frühestens ${minToTime(st.intakeMin)}, spätestens ${minToTime(st.intakeMax)})`);
  if (st.onsetAfterIntake != null) L.push(`- Wirkung spürbar: Ø ${fmtDuration(st.onsetAfterIntake)} nach Einnahme`);
  L.push(`- Wirkdauer (spürbar bis lässt nach): ${st.durationAvg != null ? `Ø ${fmtDuration(st.durationAvg)} (an ${st.durationN} Tagen erfasst)` : 'nicht erfasst'}`);
  L.push('');

  L.push(`WIRKUNGEN (Häufigkeit in ${st.checkins} Check-ins)`);
  for (const tone of ['pos', 'mid', 'neg']) {
    const list = st.effects.filter(([id]) => (store.effectOption(id)?.tone || 'neg') === tone);
    const name = TONE_LABEL[tone][0].toUpperCase() + TONE_LABEL[tone].slice(1);
    L.push(`${name}: ${list.length ? list.map(([id, n]) => `${store.optionLabel(id)} ${n}×`).join(', ') : '–'}`);
  }
  if (st.strengthAvg != null) L.push(`Gesamtstärke der Wirkung: Ø ${fmtNum(st.strengthAvg)} von 5`);
  L.push('');

  const body = (c) => `ja ${c.ja}×, etwas ${c.etwas}×, nein ${c.nein}×`;
  if (st.eaten.ja + st.eaten.etwas + st.eaten.nein + st.drank.ja + st.drank.etwas + st.drank.nein) {
    L.push('KÖRPER (Antworten in Check-ins)');
    L.push(`- Genug gegessen: ${body(st.eaten)}`);
    L.push(`- Genug getrunken: ${body(st.drank)}`);
    L.push('');
  }

  if (store.state.settings.showSideEffects) {
    L.push('NEBENWIRKUNGEN (Anzahl Tage)');
    if (st.sides.length) st.sides.forEach(([id, n]) => L.push(`- ${store.optionLabel(id)}: ${n} von ${st.dataDays} Tagen${pct(n, st.dataDays)}`));
    else L.push('- keine erfasst');
  }
  if (st.appetite.length) L.push(`- Appetit: ${st.appetite.map(([v, n]) => `${(APPETITE.find(([k]) => k === v) || [, v])[1]} ${n}×`).join(', ')}`);
  L.push('');

  L.push('SCHLAF');
  L.push(`- Schlafdauer: ${st.sleepAvg != null ? `Ø ${fmtDuration(st.sleepAvg)} (${st.sleepN} Nächte)` : 'nicht erfasst'}`);
  if (st.sleepQualityAvg != null) L.push(`- Schlafqualität: Ø ${fmtNum(st.sleepQualityAvg)} von 5`);
  L.push('');

  L.push('KOFFEIN');
  if (st.caffeineDays) {
    L.push(`- Ø ${fmtNum(st.caffeineAvg, 0)} mg an ${st.caffeineDays} Tagen mit Koffein`);
    L.push(`- Letztes Koffein: Ø ${minToTime(st.lastCaffeineAvg)} Uhr`);
  } else L.push('- nicht erfasst');
  L.push('');

  L.push('TAGESFAKTOREN');
  L.push(`- Stress: ${st.stressAvg != null ? `Ø ${fmtNum(st.stressAvg)} von 5` : 'nicht erfasst'}`);
  L.push(`- Sport an ${st.sportDays} Tagen, Alkohol an ${st.alcoholDays} Tagen`);
  if (st.waterAvg != null) L.push(`- Wasser: Ø ${fmtNum(st.waterAvg)} Gläser`);

  if (withNotes) {
    const notes = [];
    for (const k of dateRange(from, to)) {
      const d = store.state.days[k];
      if (!d) continue;
      const lines = [];
      if (d.note?.trim()) lines.push(`  ${d.note.trim().replace(/\n/g, '\n  ')}`);
      for (const ci of sortedByTime(d.checkins)) {
        if (ci.note?.trim()) lines.push(`  ${ci.time || '--:--'} (Check-in): ${ci.note.trim()}`);
      }
      if (lines.length) notes.push(`${fmtDate(k, { weekday: 'short', day: '2-digit', month: '2-digit' })}\n${lines.join('\n')}`);
    }
    L.push('');
    L.push('NOTIZEN');
    L.push(notes.length ? notes.join('\n') : '- keine');
  }
  L.push('');
  L.push(`Erstellt am ${fmtDateShort(dateKey(new Date()))} mit meinem Tagebuch (Selbstbeobachtung).`);
  return L.join('\n');
}

/* ---------------- Ereignisse ---------------- */

export function onClick(e, ctx) {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const act = btn.dataset.action;

  if (act === 'period') { period = Number(btn.dataset.p); ctx.render(); }
  if (act === 'open-day') { ctx.date = btn.dataset.date; ctx.setTab('heute'); }

  if (act === 'report') {
    if (!reportFrom || !reportTo || reportFrom > reportTo) { toast('Bitte einen gültigen Zeitraum wählen.'); return; }
    lastReport = buildReport(reportFrom, reportTo, reportNotes);
    const out = e.currentTarget.querySelector('#report-out');
    const ta = out.querySelector('textarea');
    ta.value = lastReport;
    out.hidden = false;
    // Kopieren direkt im Klick (iOS verlangt eine Nutzeraktion)
    copyText(lastReport, ta).then((ok) => toast(ok ? 'Zusammenfassung kopiert' : 'Kopieren nicht möglich – Text bitte markieren und kopieren.'));
  }
}

export function onChange(e) {
  const f = e.target.dataset.report;
  if (f === 'from') reportFrom = e.target.value;
  if (f === 'to') reportTo = e.target.value;
  if (f === 'notes') reportNotes = e.target.checked;
}
