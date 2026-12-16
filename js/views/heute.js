/*
 * Tab „Heute" – Reihenfolge der Bereiche:
 *   Wirkungs-Check-ins, Wirkverlauf, Koffein, Einnahme,
 *   (Nebenwirkungen, nur wenn in den Einstellungen eingeschaltet),
 *   Schlaf, Tagesfaktoren, Notiz.
 * Jede Eingabe wird sofort gespeichert.
 *
 * Eingabefelder tragen data-bind="pfad" (z. B. "sleep.bed"). Liegt ein Feld
 * innerhalb eines Elements mit data-ci="ID", bezieht sich der Pfad auf diesen
 * Check-in, sonst auf den Tag.
 */
import * as store from '../store.js';
import { esc, nowTime, uid, getPath, setPath, fmtDuration, diffMin, fmtNum } from '../util.js';
import { segment, SCALE5, YESNO, parseVal, updateSeg, chip, readInput, toast, confirmDialog, openDialog } from '../ui.js';
import { TONE_RANK, BODY_SCALE } from '../defaults.js';
import { effectDuration, sleepDuration, sortedByTime, caffeineTotal, lastCaffeine } from '../stats.js';

let openCheckins = new Set();   // aufgeklappte Check-ins merken
let renderedDate = null;

/** Knöpfe im Wirkverlauf legen automatisch einen Check-in mit dieser Phase an */
const PHASE_OF = { onset: 'phase-einsetzen', wearoff: 'phase-nachlassen' };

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
      <h2>Wirkungs-Check-ins <span class="num">${day.checkins.length || ''}</span></h2>
      <div id="ci-list">
        ${day.checkins.length ? sortedByTime(day.checkins).map((ci) => checkinHtml(ci, openCheckins.has(ci.id))).join('') : '<p class="empty">Noch keine Check-ins an diesem Tag.</p>'}
      </div>
      <button type="button" class="btn primary block big" data-action="add-checkin">+ Neuer Check-in</button>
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
      <h2>Koffein <span class="num" data-derived="caffeine"></span></h2>
      <form class="caf-quick" data-form="caf-add">
        <input type="text" inputmode="numeric" name="mg" placeholder="mg, z. B. 90" autocomplete="off" aria-label="Koffein in mg">
        <button class="btn primary">+ Jetzt</button>
      </form>
      ${day.caffeine.length ? `<div class="chips caf-chips">${sortedByTime(day.caffeine).map((c) =>
        `<button type="button" class="chip caf-chip" data-action="edit-caf" data-id="${esc(c.id)}">${esc(c.time || '--:--')} · ${fmtNum(Number(c.mg) || 0, 0)} mg</button>`).join('')}</div>` : ''}
    </section>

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

    ${s.showSideEffects ? `<section class="card">
      <h2>Nebenwirkungen</h2>
      <div class="chips">${optionsFor(s.sideEffectOptions, day.sideEffects).map((o) => chip(o, day.sideEffects.includes(o.id), 'sideEffects')).join('')}</div>
    </section>` : ''}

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

/** Sichtbare Optionen + ausgeblendete, die in diesem Eintrag gewählt sind; sortiert grün → gelb → rot */
function optionsFor(options, selected) {
  return options
    .filter((o) => !o.hidden || selected.includes(o.id))
    .map((o, i) => [o, i])
    .sort((a, b) => (TONE_RANK[a[0].tone] - TONE_RANK[b[0].tone]) || (a[1] - b[1]))
    .map(([o]) => o);
}

const bodyLabel = (v) => (BODY_SCALE.find(([k]) => k === v) || [, ''])[1];

function checkinSummary(ci) {
  const parts = ci.effects.map(store.optionLabel);
  if (ci.eaten) parts.push(`Gegessen: ${bodyLabel(ci.eaten)}`);
  if (ci.drank) parts.push(`Getrunken: ${bodyLabel(ci.drank)}`);
  return parts.join(', ') || ci.note || 'Noch nichts ausgewählt';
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
        <div class="sub">Körper</div>
        <div class="body-row"><span>Genug gegessen</span>${segment('eaten', BODY_SCALE, ci.eaten, 'str')}</div>
        <div class="body-row"><span>Genug getrunken</span>${segment('drank', BODY_SCALE, ci.drank, 'str')}</div>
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
  const parts = [];
  if (sinceIntake != null && !day.intake.skipped) parts.push(`Wirkeintritt ${fmtDuration(sinceIntake)} nach Einnahme`);
  if (dur != null) parts.push(`Wirkdauer ${fmtDuration(dur)}`);
  el.querySelector('[data-derived="duration"]').textContent = parts.join(' · ') || 'Tippe auf einen Knopf, um die aktuelle Uhrzeit zu speichern.';
  const sl = sleepDuration(day);
  el.querySelector('[data-derived="sleep"]').textContent = sl != null ? `Schlafdauer: ${fmtDuration(sl)}` : 'Schlafdauer wird berechnet, sobald beide Zeiten eingetragen sind.';
  const last = lastCaffeine(day);
  el.querySelector('[data-derived="caffeine"]').textContent = day.caffeine.length ? `${fmtNum(caffeineTotal(day), 0)} mg · zuletzt ${last || '–'}` : '';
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

/** Check-in für „Wirkung spürbar/lässt nach" anlegen bzw. dessen Uhrzeit aktualisieren */
function phaseCheckin(day, path, time) {
  const phaseId = PHASE_OF[path];
  if (!phaseId) return null;
  let ci = day.checkins.find((c) => c.effects.includes(phaseId));
  if (ci) ci.time = time;
  else {
    ci = { id: uid(), time, effects: [phaseId], strength: null, note: '', eaten: null, drank: null };
    day.checkins.push(ci);
  }
  return ci;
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

/** Koffein: mg eintippen, Uhrzeit = jetzt */
export function onSubmit(e, ctx) {
  const form = e.target.closest('form[data-form="caf-add"]');
  if (!form) return;
  const raw = form.elements.mg.value.replace(',', '.').trim();
  const mg = Number(raw);
  if (!raw || !(mg > 0)) { toast('Bitte mg eingeben.'); form.elements.mg.focus(); return; }
  const day = store.getDay(ctx.date);
  const entry = { id: uid(), time: nowTime(), mg };
  day.caffeine.push(entry);
  store.saveDay(ctx.date);
  ctx.render();
  toast(`${fmtNum(mg, 0)} mg um ${entry.time} eingetragen`, {
    action: 'Rückgängig',
    onAction: () => { day.caffeine = day.caffeine.filter((c) => c !== entry); store.saveDay(ctx.date); ctx.render(); },
  });
}

/** Koffein-Eintrag bearbeiten oder löschen */
async function editCaffeine(ctx, c) {
  const { action, form } = await openDialog({
    title: 'Koffein bearbeiten',
    body: `<div class="grid-2">
      <label class="field"><span>Uhrzeit</span><input type="time" name="time" value="${esc(c.time)}"></label>
      <label class="field"><span>mg</span><input type="text" inputmode="numeric" name="mg" value="${esc(c.mg)}"></label></div>`,
    actions: [
      { value: 'delete', label: 'Löschen', style: 'danger-text' },
      { value: 'cancel', label: 'Abbrechen' },
      { value: 'save', label: 'Speichern', style: 'primary' },
    ],
  });
  const day = store.getDay(ctx.date);
  if (action === 'save') {
    const f = new FormData(form);
    const mg = Number(String(f.get('mg') || '').replace(',', '.'));
    if (mg > 0) c.mg = mg;
    c.time = f.get('time') || c.time;
    store.saveDay(ctx.date);
    ctx.render();
  } else if (action === 'delete') {
    const idx = day.caffeine.indexOf(c);
    day.caffeine.splice(idx, 1);
    store.saveDay(ctx.date);
    ctx.render();
    toast('Koffein-Eintrag gelöscht', { action: 'Rückgängig', onAction: () => { day.caffeine.splice(idx, 0, c); store.saveDay(ctx.date); ctx.render(); } });
  }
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
    if (path === 'intake.time') {
      el.querySelector('[data-bind="intake.time"]').value = t;
      fillDefaultDose(el, day);
      afterChange(el, ctx, day, null);
      toast(`${t} gespeichert`, { duration: 2000 });
    } else {
      // Wirkverlauf: passenden Check-in anlegen und aufklappen
      const ci = phaseCheckin(day, path, t);
      store.saveDay(ctx.date);
      ctx.render();
      const node = el.querySelector(`[data-ci="${ci.id}"]`);
      if (node) node.open = true;
      toast(`${t} gespeichert · Check-in angelegt`, { duration: 2500 });
    }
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

  if (act === 'add-checkin') {
    const ci = { id: uid(), time: nowTime(), effects: [], strength: null, note: '', eaten: null, drank: null };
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

  if (act === 'edit-caf') {
    const c = day.caffeine.find((x) => x.id === btn.dataset.id);
    if (c) editCaffeine(ctx, c);
  }

  if (act === 'goto-settings') ctx.setTab('einstellungen');
}
