/*
 * Tab „Heute": Einnahme, Wirkverlauf, Check-ins, Nebenwirkungen, Schlaf,
 * Wasser, Tagesfaktoren, Notiz. Jede Eingabe wird sofort gespeichert.
 *
 * Eingabefelder tragen data-bind="pfad" (z. B. "sleep.bed"). Liegt ein Feld
 * innerhalb eines Elements mit data-ci="ID", bezieht sich der Pfad auf diesen
 * Check-in, sonst auf den Tag.
 */
import * as store from '../store.js';
import { esc, nowTime, uid, getPath, setPath, fmtDuration, diffMin } from '../util.js';
import { segment, SCALE5, YESNO, parseVal, updateSeg, chip, readInput, toast, confirmDialog } from '../ui.js';
import { effectDuration, sleepDuration, sortedByTime } from '../stats.js';

let openCheckins = new Set();   // aufgeklappte Check-ins merken
let renderedDate = null;

export function render(el, ctx) {
  // Offene Check-ins vom letzten Aufbau übernehmen (nur gleicher Tag)
  if (renderedDate === ctx.date) {
    openCheckins = new Set([...el.querySelectorAll('details.checkin[open]')].map((d) => d.dataset.ci));
  } else {
    openCheckins = new Set();
  }
  renderedDate = ctx.date;

  const s = store.state.settings;
  const day = store.getDay(ctx.date);

  el.innerHTML = `
    ${exportBanner()}
    <section class="card">
      <h2>Einnahme</h2>
      <div class="row">
        <label class="field grow"><span>Uhrzeit</span>
          <input type="time" data-bind="intake.time" value="${esc(day.intake.time)}"></label>
        <button type="button" class="btn" data-action="now" data-path="intake.time">Jetzt</button>
      </div>
      <label class="field"><span>Dosis in mg</span>
        <input type="text" inputmode="decimal" data-bind="intake.dose" data-kind="num" value="${day.intake.dose ?? ''}" placeholder="${esc(s.defaultDose)} (Standard)"></label>
      <label class="switch-row"><span>Einnahme vergessen/ausgelassen</span>
        <input type="checkbox" class="switch" data-bind="intake.skipped" ${day.intake.skipped ? 'checked' : ''}></label>
    </section>

    <section class="card">
      <h2>Wirkverlauf</h2>
      <div class="stamp">
        <button type="button" class="btn primary" data-action="now" data-path="onset">Wirkung spürbar</button>
        <input type="time" data-bind="onset" value="${esc(day.onset)}" aria-label="Uhrzeit Wirkung spürbar">
      </div>
      <div class="stamp">
        <button type="button" class="btn" data-action="now" data-path="wearoff">Wirkung lässt nach</button>
        <input type="time" data-bind="wearoff" value="${esc(day.wearoff)}" aria-label="Uhrzeit Wirkung lässt nach">
      </div>
      <p class="hint" data-derived="duration"></p>
    </section>

    <section class="card">
      <h2>Wirkungs-Check-ins <span class="num">${day.checkins.length || ''}</span></h2>
      <div id="ci-list">
        ${day.checkins.length ? sortedByTime(day.checkins).map((ci) => checkinHtml(ci, openCheckins.has(ci.id))).join('') : '<p class="empty">Noch keine Check-ins an diesem Tag.</p>'}
      </div>
      <button type="button" class="btn primary block big" data-action="add-checkin">+ Neuer Check-in</button>
    </section>

    <section class="card">
      <h2>Nebenwirkungen</h2>
      <div class="chips">${optionsFor(s.sideEffectOptions, day.sideEffects).map((o) => chip(o, day.sideEffects.includes(o.id), 'sideEffects')).join('')}</div>
    </section>

    <section class="card">
      <h2>Schlaf <span class="num">vergangene Nacht</span></h2>
      <div class="grid-2">
        <label class="field"><span>Zubettgehen</span><input type="time" data-bind="sleep.bed" value="${esc(day.sleep.bed)}"></label>
        <label class="field"><span>Aufwachen</span><input type="time" data-bind="sleep.wake" value="${esc(day.sleep.wake)}"></label>
      </div>
      <p class="hint" data-derived="sleep"></p>
      <div class="sub">Qualität (1 = schlecht, 5 = sehr gut)</div>
      ${segment('sleep.quality', SCALE5, day.sleep.quality, 'num', 'tall')}
    </section>

    <section class="card">
      <h2>Wasser</h2>
      <div class="counter">
        <button type="button" class="btn" data-action="water" data-d="-1" aria-label="Ein Glas weniger">−</button>
        <div class="value"><div class="big-num" data-derived="water">${day.water}</div><div class="muted">Gläser</div></div>
        <button type="button" class="btn primary" data-action="water" data-d="1" aria-label="Ein Glas mehr">+</button>
      </div>
    </section>

    <section class="card">
      <h2>Tagesfaktoren</h2>
      <div class="sub">Stress (1 = kaum, 5 = sehr hoch)</div>
      ${segment('factors.stress', SCALE5, day.factors.stress, 'num', 'tall')}
      <div class="sub">Sport</div>
      ${segment('factors.sport', YESNO, day.factors.sport, 'bool', 'tall')}
      <div class="sub">Alkohol</div>
      ${segment('factors.alcohol', YESNO, day.factors.alcohol, 'bool', 'tall')}
    </section>

    <section class="card">
      <h2>Notiz zum Tag</h2>
      <textarea data-bind="note" rows="4" placeholder="Was war heute besonders?">${esc(day.note)}</textarea>
    </section>
  `;
  updateDerived(el, day);
}

/** Sichtbare Optionen + ausgeblendete, die in diesem Eintrag gewählt sind */
function optionsFor(options, selected) {
  return options.filter((o) => !o.hidden || selected.includes(o.id));
}

function checkinSummary(ci) {
  if (!ci.effects.length && !ci.note) return 'Noch nichts ausgewählt';
  const labels = ci.effects.map(store.optionLabel);
  return labels.join(', ') || ci.note;
}

function checkinHtml(ci, open) {
  const s = store.state.settings;
  const groups = s.effectGroups.map((g) => {
    const opts = optionsFor(s.effectOptions.filter((o) => o.group === g.id), ci.effects);
    if (!opts.length) return '';
    return `<div class="sub">${esc(g.label)}</div><div class="chips">${opts.map((o) => chip(o, ci.effects.includes(o.id), 'effects')).join('')}</div>`;
  }).join('');
  return `
    <details class="checkin" data-ci="${esc(ci.id)}" ${open ? 'open' : ''}>
      <summary>
        <span class="ci-time">${esc(ci.time || '--:--')}</span>
        <span class="ci-sum">${esc(checkinSummary(ci))}</span>
        ${ci.strength ? `<span class="badge">${ci.strength}/5</span>` : ''}
      </summary>
      <div class="ci-body">
        <label class="field" style="margin-top:10px"><span>Uhrzeit</span><input type="time" data-bind="time" value="${esc(ci.time)}"></label>
        ${groups}
        <div class="sub">Gesamtstärke (optional)</div>
        ${segment('strength', SCALE5, ci.strength, 'num', 'tall')}
        <label class="field" style="margin-top:10px"><span>Notiz (optional)</span>
          <textarea data-bind="note" rows="2">${esc(ci.note)}</textarea></label>
        <div class="btn-row">
          <button type="button" class="btn danger-text" data-action="del-checkin">Löschen</button>
          <button type="button" class="btn" data-action="close-checkin">Fertig</button>
        </div>
      </div>
    </details>`;
}

/** Berechnete Anzeigen aktualisieren (ohne die Felder neu aufzubauen) */
function updateDerived(el, day) {
  const dur = effectDuration(day);
  const sinceIntake = diffMin(day.intake.time, day.onset);
  const dEl = el.querySelector('[data-derived="duration"]');
  const parts = [];
  if (sinceIntake != null && !day.intake.skipped) parts.push(`Wirkeintritt ${fmtDuration(sinceIntake)} nach Einnahme`);
  if (dur != null) parts.push(`Wirkdauer ${fmtDuration(dur)}`);
  dEl.textContent = parts.join(' · ') || 'Tippe auf einen Knopf, um die aktuelle Uhrzeit zu speichern.';
  const sl = sleepDuration(day);
  el.querySelector('[data-derived="sleep"]').textContent = sl != null ? `Schlafdauer: ${fmtDuration(sl)}` : 'Schlafdauer wird berechnet, sobald beide Zeiten eingetragen sind.';
  el.querySelector('[data-derived="water"]').textContent = day.water;
}

function exportBanner() {
  if (!store.exportOverdue()) return '';
  const last = store.state.meta.lastExport;
  return `<div class="notice warn"><span>${last ? `Letzte Datensicherung vor ${store.exportAgeDays()} Tagen.` : 'Noch keine Datensicherung gemacht.'}</span>
    <button type="button" class="btn small" data-action="goto-settings">Sichern</button></div>`;
}

/* ---------------- Ereignisse ---------------- */

/** Ziel eines Feldes: Check-in (falls innerhalb data-ci) oder der Tag */
function targetOf(node, day) {
  const ciEl = node.closest('[data-ci]');
  if (!ciEl) return { obj: day, ciEl: null };
  return { obj: day.checkins.find((c) => c.id === ciEl.dataset.ci), ciEl };
}

function afterChange(el, ctx, day, ciEl) {
  store.saveDay(ctx.date);
  updateDerived(el, day);
  if (ciEl) refreshSummary(ciEl, day);
}

function refreshSummary(ciEl, day) {
  const ci = day.checkins.find((c) => c.id === ciEl.dataset.ci);
  if (!ci) return;
  ciEl.querySelector('.ci-time').textContent = ci.time || '--:--';
  ciEl.querySelector('.ci-sum').textContent = checkinSummary(ci);
  let badge = ciEl.querySelector('summary .badge');
  if (ci.strength && !badge) {
    badge = document.createElement('span');
    badge.className = 'badge';
    ciEl.querySelector('summary').append(badge);
  }
  if (badge) ci.strength ? (badge.textContent = `${ci.strength}/5`) : badge.remove();
}

/** Standarddosis eintragen, sobald eine Einnahmezeit gesetzt wird */
function fillDefaultDose(el, day) {
  if (day.intake.time && day.intake.dose == null) {
    day.intake.dose = store.state.settings.defaultDose;
    el.querySelector('[data-bind="intake.dose"]').value = day.intake.dose;
  }
}

export function onInput(e, ctx) {
  const input = e.target.closest('[data-bind]');
  if (!input || input.type === 'checkbox') return;
  const day = store.getDay(ctx.date);
  const { obj, ciEl } = targetOf(input, day);
  if (!obj) return;
  setPath(obj, input.dataset.bind, readInput(input));
  afterChange(e.currentTarget, ctx, day, ciEl);
}

export function onChange(e, ctx) {
  const input = e.target.closest('[data-bind]');
  if (!input) return;
  const day = store.getDay(ctx.date);
  const { obj, ciEl } = targetOf(input, day);
  if (!obj) return;
  setPath(obj, input.dataset.bind, readInput(input));
  if (input.dataset.bind === 'intake.time') fillDefaultDose(e.currentTarget, day);
  afterChange(e.currentTarget, ctx, day, ciEl);
}

export async function onClick(e, ctx) {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const el = e.currentTarget;
  const day = store.getDay(ctx.date);
  const { obj, ciEl } = targetOf(btn, day);
  const act = btn.dataset.action;

  if (act === 'now') {
    const path = btn.dataset.path;
    const t = nowTime();
    const cur = getPath(obj, path);
    if (cur && cur !== t && !(await confirmDialog('Uhrzeit ersetzen?', `Bisher eingetragen: ${cur}. Durch ${t} ersetzen?`, 'Ersetzen'))) return;
    setPath(obj, path, t);
    el.querySelector(`[data-bind="${path}"]`).value = t;
    if (path === 'intake.time') fillDefaultDose(el, day);
    afterChange(el, ctx, day, null);
    toast(`${t} gespeichert`, { duration: 2000 });
  }

  if (act === 'seg') {
    const path = btn.dataset.path;
    let v = parseVal(btn.dataset.kind, btn.dataset.value);
    if (getPath(obj, path) === v) v = null;   // erneut tippen = Auswahl aufheben
    setPath(obj, path, v);
    updateSeg(btn.parentElement, v);
    afterChange(el, ctx, day, ciEl);
  }

  if (act === 'chip') {
    const list = obj[btn.dataset.list];
    const id = btn.dataset.id;
    const i = list.indexOf(id);
    if (i >= 0) list.splice(i, 1); else list.push(id);
    btn.classList.toggle('on', i < 0);
    btn.setAttribute('aria-pressed', i < 0);
    afterChange(el, ctx, day, ciEl);
  }

  if (act === 'water') {
    day.water = Math.max(0, day.water + Number(btn.dataset.d));
    afterChange(el, ctx, day, null);
  }

  if (act === 'add-checkin') {
    const ci = { id: uid(), time: nowTime(), effects: [], strength: null, note: '' };
    day.checkins.push(ci);
    store.saveDay(ctx.date);
    ctx.render();
    const node = el.querySelector(`[data-ci="${ci.id}"]`);
    node.open = true;
    node.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  if (act === 'close-checkin') {
    ciEl.open = false;
    ciEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  if (act === 'del-checkin') {
    const idx = day.checkins.findIndex((c) => c.id === ciEl.dataset.ci);
    const [removed] = day.checkins.splice(idx, 1);
    store.saveDay(ctx.date);
    ctx.render();
    toast('Check-in gelöscht', {
      action: 'Rückgängig',
      onAction: () => { day.checkins.splice(idx, 0, removed); store.saveDay(ctx.date); ctx.render(); },
    });
  }

  if (act === 'goto-settings') ctx.setTab('einstellungen');
}
