/*
 * Tab „Essen & Koffein": Appetit, Mahlzeiten (mit optionalen Nährwerten)
 * und Koffein per Schnellauswahl.
 */
import * as store from '../store.js';
import { esc, nowTime, uid, fmtNum } from '../util.js';
import { segment, updateSeg, parseVal, openDialog, toast, readInput } from '../ui.js';
import { APPETITE, MEAL_TYPES } from '../defaults.js';
import { caffeineTotal, lastCaffeine, sortedByTime } from '../stats.js';

const mealLabel = (type) => (MEAL_TYPES.find(([v]) => v === type) || [, 'Mahlzeit'])[1];

export function render(el, ctx) {
  const day = store.getDay(ctx.date);
  const s = store.state.settings;

  el.innerHTML = `
    <section class="card">
      <h2>Appetit</h2>
      ${segment('appetite', APPETITE, day.appetite, 'str', 'tall')}
    </section>

    <section class="card">
      <h2>Mahlzeiten <span class="num">${day.meals.length || ''}</span></h2>
      ${day.meals.length ? `<ul class="list">${sortedByTime(day.meals).map(mealHtml).join('')}</ul>` : '<p class="empty">Noch keine Mahlzeit eingetragen.</p>'}
      <button type="button" class="btn primary block big" data-action="add-meal" style="margin-top:8px">+ Mahlzeit hinzufügen</button>
    </section>

    <section class="card">
      <h2>Koffein</h2>
      <div class="kpis">
        <div class="kpi"><div class="k-label">Summe</div><div class="k-val" data-derived="caf-total"></div></div>
        <div class="kpi"><div class="k-label">Letztes Koffein</div><div class="k-val" data-derived="caf-last"></div></div>
      </div>
      <div class="sub">Antippen zum Hinzufügen (Uhrzeit: jetzt)</div>
      <div class="caf-grid">
        ${s.caffeineTypes.map((t) => `<button type="button" class="caf-btn" data-action="add-caf" data-id="${esc(t.id)}"><b>${esc(t.name)}</b><small>${esc(t.mg)} mg</small></button>`).join('')}
      </div>
      ${day.caffeine.length ? `<div class="sub">Einträge (Uhrzeit und mg änderbar)</div>
        <div>${sortedByTime(day.caffeine).map(cafHtml).join('')}</div>` : ''}
    </section>
  `;
  updateDerived(el, day);
}

function mealHtml(m) {
  const n = [
    m.kcal != null && `${fmtNum(m.kcal, 0)} kcal`,
    m.protein != null && `E ${fmtNum(m.protein)} g`,
    m.carbs != null && `KH ${fmtNum(m.carbs)} g`,
    m.fat != null && `F ${fmtNum(m.fat)} g`,
  ].filter(Boolean).join(' · ');
  return `<li><button type="button" class="list-item" data-action="edit-meal" data-id="${esc(m.id)}">
    <span class="li-time">${esc(m.time || '--:--')}</span>
    <span class="li-main"><span class="li-title">${esc(mealLabel(m.type))}</span>
      ${m.desc ? `<div class="li-sub">${esc(m.desc)}</div>` : ''}
      ${n ? `<div class="li-sub">${n}</div>` : ''}</span>
    <span class="muted" aria-hidden="true">›</span>
  </button></li>`;
}

function cafHtml(c) {
  return `<div class="caf-row" data-caf="${esc(c.id)}">
    <span class="caf-name">${esc(c.name)}</span>
    <input type="time" data-field="time" value="${esc(c.time)}" aria-label="Uhrzeit">
    <input type="text" inputmode="numeric" data-field="mg" data-kind="num" value="${c.mg ?? ''}" aria-label="Milligramm">
    <button type="button" class="icon-btn" data-action="del-caf" aria-label="${esc(c.name)} löschen">✕</button>
  </div>`;
}

function updateDerived(el, day) {
  el.querySelector('[data-derived="caf-total"]').textContent = `${fmtNum(caffeineTotal(day), 0)} mg`;
  el.querySelector('[data-derived="caf-last"]').textContent = lastCaffeine(day) || '–';
}

/** Vorschlag für die Art der Mahlzeit nach Uhrzeit */
function guessType(time) {
  const h = Number(time.slice(0, 2));
  if (h >= 4 && h < 11) return 'fruehstueck';
  if (h >= 11 && h < 15) return 'mittag';
  if (h >= 17 && h < 22) return 'abend';
  return 'snack';
}

/** Dialog zum Anlegen/Bearbeiten einer Mahlzeit */
async function mealDialog(ctx, meal) {
  const isNew = !meal;
  const m = meal || { time: nowTime(), type: guessType(nowTime()), desc: '' };
  const num = (name, label, unit) => `<label class="field"><span>${label} (${unit})</span>
    <input type="text" inputmode="decimal" name="${name}" value="${m[name] ?? ''}"></label>`;
  const hasNutr = ['kcal', 'protein', 'carbs', 'fat'].some((k) => m[k] != null);

  const { action, form } = await openDialog({
    title: isNew ? 'Mahlzeit hinzufügen' : 'Mahlzeit bearbeiten',
    body: `
      <label class="field"><span>Uhrzeit</span><input type="time" name="time" value="${esc(m.time)}"></label>
      <div class="field"><span>Art</span>
        <div class="seg tall">${MEAL_TYPES.map(([v, l]) => `<label class="seg-btn"><input type="radio" name="type" value="${v}" ${m.type === v ? 'checked' : ''}>${l}</label>`).join('')}</div>
      </div>
      <label class="field"><span>Beschreibung</span><textarea name="desc" rows="2" placeholder="z. B. Müsli mit Joghurt">${esc(m.desc)}</textarea></label>
      <details class="more" ${hasNutr ? 'open' : ''}><summary>Nährwerte (optional)</summary>
        <div class="grid-2">${num('kcal', 'Kalorien', 'kcal')}${num('protein', 'Eiweiß', 'g')}${num('carbs', 'Kohlenhydrate', 'g')}${num('fat', 'Fett', 'g')}</div>
      </details>`,
    actions: [
      ...(isNew ? [] : [{ value: 'delete', label: 'Löschen', style: 'danger-text' }]),
      { value: 'cancel', label: 'Abbrechen' },
      { value: 'save', label: 'Speichern', style: 'primary' },
    ],
  });

  const day = store.getDay(ctx.date);
  if (action === 'save') {
    const f = new FormData(form);
    const n = (k) => {
      const v = String(f.get(k) || '').replace(',', '.').trim();
      return v === '' || isNaN(Number(v)) ? null : Number(v);
    };
    const data = { time: f.get('time') || '', type: f.get('type') || 'snack', desc: String(f.get('desc') || '').trim(), kcal: n('kcal'), protein: n('protein'), carbs: n('carbs'), fat: n('fat') };
    if (isNew) day.meals.push({ id: uid(), ...data });
    else Object.assign(meal, data);
    store.saveDay(ctx.date);
    ctx.render();
  } else if (action === 'delete') {
    const idx = day.meals.indexOf(meal);
    day.meals.splice(idx, 1);
    store.saveDay(ctx.date);
    ctx.render();
    toast('Mahlzeit gelöscht', { action: 'Rückgängig', onAction: () => { day.meals.splice(idx, 0, meal); store.saveDay(ctx.date); ctx.render(); } });
  }
}

/* ---------------- Ereignisse ---------------- */

export function onClick(e, ctx) {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const day = store.getDay(ctx.date);
  const act = btn.dataset.action;

  if (act === 'seg') {
    let v = parseVal(btn.dataset.kind, btn.dataset.value);
    if (day[btn.dataset.path] === v) v = null;
    day[btn.dataset.path] = v;
    updateSeg(btn.parentElement, v);
    store.saveDay(ctx.date);
  }

  if (act === 'add-meal') mealDialog(ctx, null);
  if (act === 'edit-meal') mealDialog(ctx, day.meals.find((m) => m.id === btn.dataset.id));

  if (act === 'add-caf') {
    const t = store.state.settings.caffeineTypes.find((x) => x.id === btn.dataset.id);
    const entry = { id: uid(), time: nowTime(), typeId: t.id, name: t.name, mg: t.mg };
    day.caffeine.push(entry);
    store.saveDay(ctx.date);
    ctx.render();
    toast(`${t.name} (${t.mg} mg) um ${entry.time} eingetragen`, {
      action: 'Rückgängig',
      onAction: () => { day.caffeine = day.caffeine.filter((c) => c !== entry); store.saveDay(ctx.date); ctx.render(); },
    });
  }

  if (act === 'del-caf') {
    const id = btn.closest('[data-caf]').dataset.caf;
    const idx = day.caffeine.findIndex((c) => c.id === id);
    const [removed] = day.caffeine.splice(idx, 1);
    store.saveDay(ctx.date);
    ctx.render();
    toast(`${removed.name} gelöscht`, { action: 'Rückgängig', onAction: () => { day.caffeine.splice(idx, 0, removed); store.saveDay(ctx.date); ctx.render(); } });
  }
}

/** Koffein-Einträge direkt in der Liste ändern */
export function onInput(e, ctx) {
  const input = e.target.closest('[data-field]');
  const row = e.target.closest('[data-caf]');
  if (!input || !row) return;
  const day = store.getDay(ctx.date);
  const c = day.caffeine.find((x) => x.id === row.dataset.caf);
  if (!c) return;
  c[input.dataset.field] = readInput(input);
  store.saveDay(ctx.date);
  updateDerived(e.currentTarget, day);
}
export const onChange = onInput;
