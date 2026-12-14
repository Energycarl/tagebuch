/*
 * Tab „Einstellungen": Datensicherung (Export/Import), Standarddosis,
 * Koffeinwerte, Optionslisten bearbeiten, alle Daten löschen.
 */
import * as store from '../store.js';
import { esc, uid, dateKey, avg } from '../util.js';
import { toast, openDialog, saveFile } from '../ui.js';
import { APPETITE, MEAL_TYPES } from '../defaults.js';
import { doseOf, effectDuration, sleepDuration, caffeineTotal, lastCaffeine } from '../stats.js';

export function render(el) {
  const s = store.state.settings;
  const meta = store.state.meta;
  const overdue = store.exportOverdue();
  const lastText = meta.lastExport
    ? `Letzter Export: ${new Date(meta.lastExport).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })} (vor ${store.exportAgeDays()} Tagen)`
    : 'Noch nie exportiert.';

  el.innerHTML = `
    <section class="card">
      <h2>Datensicherung</h2>
      <div class="notice ${overdue || !meta.lastExport ? 'warn' : 'ok'}" style="margin-bottom:10px"><span>${esc(lastText)}${overdue ? '<br><b>Bitte jetzt sichern.</b>' : ''}</span></div>
      <p class="hint" style="margin:0 0 10px">Deine Daten liegen nur auf diesem Gerät. Exportiere regelmäßig und speichere die Datei z. B. in „Dateien" oder iCloud Drive.</p>
      <div class="btn-row">
        <button type="button" class="btn primary" data-action="export-json">Export JSON</button>
        <button type="button" class="btn" data-action="export-csv">Export CSV</button>
      </div>
      <button type="button" class="btn block" data-action="import" style="margin-top:8px">JSON importieren …</button>
      <input type="file" id="import-file" accept="application/json,.json" hidden>
    </section>

    <section class="card">
      <h2>Einnahme</h2>
      <label class="field"><span>Standarddosis in mg</span>
        <input type="text" inputmode="decimal" data-set="defaultDose" value="${esc(s.defaultDose)}"></label>
      <p class="hint" style="margin:0">Wird eingetragen, sobald du eine Einnahmezeit setzt.</p>
    </section>

    <section class="card">
      <h2>Koffein-Schnellauswahl</h2>
      ${s.caffeineTypes.map((t) => `<div class="caf-set-row" data-caf-type="${esc(t.id)}">
        <input type="text" data-field="name" value="${esc(t.name)}" aria-label="Name">
        <input type="text" inputmode="numeric" data-field="mg" value="${esc(t.mg)}" aria-label="Milligramm">
        <button type="button" class="icon-btn" data-action="caf-del" aria-label="${esc(t.name)} entfernen">✕</button>
      </div>`).join('')}
      <form class="opt-add" data-form="caf-add">
        <input type="text" name="name" placeholder="Neues Getränk" autocomplete="off">
        <input type="text" name="mg" inputmode="numeric" placeholder="mg" style="width:80px;flex:none">
        <button class="btn primary" aria-label="Hinzufügen">+</button>
      </form>
    </section>

    <section class="card">
      <h2>Wirkungen</h2>
      <p class="hint" style="margin:0 0 6px">Umbenennen, als positiv/negativ markieren oder ausblenden. Ausgeblendete bleiben in alten Einträgen erhalten.</p>
      ${s.effectGroups.map((g) => `
        <div class="sub">${esc(g.label)}</div>
        ${s.effectOptions.filter((o) => o.group === g.id).map((o) => optRow(o, 'effect')).join('')}
        <form class="opt-add" data-form="opt-add" data-kind="effect" data-group="${esc(g.id)}">
          <input type="text" name="label" placeholder="Neue Option in „${esc(g.label)}“" autocomplete="off">
          <button class="btn primary" aria-label="Hinzufügen">+</button>
        </form>`).join('')}
    </section>

    <section class="card">
      <h2>Nebenwirkungen</h2>
      ${s.sideEffectOptions.map((o) => optRow(o, 'side')).join('')}
      <form class="opt-add" data-form="opt-add" data-kind="side">
        <input type="text" name="label" placeholder="Neue Nebenwirkung" autocomplete="off">
        <button class="btn primary" aria-label="Hinzufügen">+</button>
      </form>
    </section>

    <section class="card">
      <h2>Alle Daten löschen</h2>
      <p class="hint" style="margin:0 0 10px">Löscht alle Einträge, To-dos und Einstellungen auf diesem Gerät. Das kann nicht rückgängig gemacht werden.</p>
      <button type="button" class="btn danger block" data-action="delete-all">Alle Daten löschen …</button>
    </section>

    <p class="hint" style="text-align:center">Speicher: ${esc(store.backendName())} · Datenformat v${store.SCHEMA_VERSION} · ${store.contentDays().length} Tage erfasst</p>
  `;
}

function optRow(o, kind) {
  return `<div class="opt-row${o.hidden ? ' is-hidden' : ''}" data-opt="${esc(o.id)}" data-kind="${kind}">
    <input type="text" value="${esc(o.label)}" aria-label="Bezeichnung">
    <button type="button" class="mini-btn ${o.positive ? 'pos' : 'neg'}" data-action="opt-pol" aria-label="Positiv oder negativ umschalten">${o.positive ? '＋ positiv' : '− negativ'}</button>
    <button type="button" class="mini-btn" data-action="opt-hide">${o.hidden ? 'Einblenden' : 'Ausblenden'}</button>
  </div>`;
}

const optList = (kind) => (kind === 'side' ? store.state.settings.sideEffectOptions : store.state.settings.effectOptions);

/* ---------------- CSV ---------------- */

/** Eine Zeile pro Tag, Semikolon-getrennt (öffnet sich direkt in deutschem Excel/Numbers) */
export function buildCsv() {
  const cell = (v) => {
    const s = v == null ? '' : String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const num = (v) => (v == null ? '' : String(Math.round(v * 100) / 100).replace('.', ','));
  const mealName = (t) => (MEAL_TYPES.find(([k]) => k === t) || [, t])[1];
  const header = ['Datum', 'Einnahmezeit', 'Dosis mg', 'Ausgelassen', 'Wirkung spürbar', 'Wirkung lässt nach', 'Wirkdauer min',
    'Check-ins', 'Wirkungen', 'Ø Stärke', 'Check-in-Notizen', 'Nebenwirkungen', 'Zubettgehen', 'Aufwachen', 'Schlafdauer min',
    'Schlafqualität', 'Wasser Gläser', 'Stress', 'Sport', 'Alkohol', 'Appetit', 'Mahlzeiten', 'Kalorien', 'Koffein mg',
    'Letztes Koffein', 'Koffein-Einträge', 'Notiz'];
  const yn = (b) => (b === true ? 'ja' : b === false ? 'nein' : '');
  const rows = store.contentDays().reverse().map((k) => {
    const d = store.state.days[k];
    const kcal = d.meals.filter((m) => m.kcal != null);
    return [
      k, d.intake.time, num(doseOf(d)), d.intake.skipped ? 'ja' : '', d.onset, d.wearoff, num(effectDuration(d)),
      d.checkins.length,
      d.checkins.map((c) => `${c.time}: ${c.effects.map(store.optionLabel).join(', ')}`).join(' | '),
      num(avg(d.checkins.map((c) => c.strength))),
      d.checkins.filter((c) => c.note).map((c) => `${c.time}: ${c.note}`).join(' | '),
      d.sideEffects.map(store.optionLabel).join(', '),
      d.sleep.bed, d.sleep.wake, num(sleepDuration(d)), d.sleep.quality ?? '', d.water || '',
      d.factors.stress ?? '', yn(d.factors.sport), yn(d.factors.alcohol),
      (APPETITE.find(([v]) => v === d.appetite) || [, ''])[1],
      d.meals.map((m) => `${m.time} ${mealName(m.type)}${m.desc ? ': ' + m.desc : ''}`).join(' | '),
      kcal.length ? num(kcal.reduce((a, m) => a + m.kcal, 0)) : '',
      num(caffeineTotal(d)) || '', lastCaffeine(d) || '',
      d.caffeine.map((c) => `${c.time} ${c.name} ${c.mg} mg`).join(' | '),
      d.note,
    ].map(cell).join(';');
  });
  // BOM, damit Excel die Umlaute richtig erkennt
  return '﻿' + [header.join(';'), ...rows].join('\r\n');
}

/* ---------------- Import ---------------- */

async function handleImport(file, ctx) {
  let data;
  try {
    data = store.parseImport(JSON.parse(await file.text()));
  } catch (e) {
    toast(e instanceof SyntaxError ? 'Die Datei ist kein gültiges JSON.' : e.message, { duration: 7000 });
    return;
  }
  const n = Object.keys(data.days).length;
  const { action } = await openDialog({
    title: 'Daten importieren',
    body: `<p>Die Datei enthält <b>${n} Tage</b> und <b>${data.todos.length} Aufgaben</b>.</p>
      <p><b>Zusammenführen:</b> Bestehende Einträge bleiben, neue kommen dazu.<br>
      <b>Ersetzen:</b> Alle Daten auf diesem Gerät werden durch die Datei ersetzt.</p>`,
    actions: [
      { value: 'cancel', label: 'Abbrechen' },
      { value: 'replace', label: 'Ersetzen', style: 'danger' },
      { value: 'merge', label: 'Zusammenführen', style: 'primary' },
    ],
  });
  if (action !== 'merge' && action !== 'replace') return;
  if (action === 'replace') {
    const { action: really } = await openDialog({
      title: 'Wirklich ersetzen?',
      body: '<p>Alle bisherigen Daten auf diesem Gerät gehen verloren. Tipp: Vorher exportieren.</p>',
      actions: [{ value: 'cancel', label: 'Abbrechen' }, { value: 'ok', label: 'Ersetzen', style: 'danger' }],
    });
    if (really !== 'ok') return;
  }
  await store.applyImport(data, action);
  ctx.render();
  toast(action === 'merge' ? 'Daten zusammengeführt' : 'Daten ersetzt');
}

/* ---------------- Ereignisse ---------------- */

export async function onClick(e, ctx) {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const el = e.currentTarget;
  const s = store.state.settings;
  const act = btn.dataset.action;
  const today = dateKey(new Date());

  if (act === 'export-json') {
    // kein await davor: iOS erlaubt das Teilen-Menü nur direkt nach dem Antippen
    const ok = await saveFile(`elvanse-tagebuch-${today}.json`, JSON.stringify(store.exportObject(), null, 2), 'application/json');
    if (ok) { store.markExported(); ctx.render(); toast('Export erstellt'); }
  }
  if (act === 'export-csv') {
    const ok = await saveFile(`elvanse-tagebuch-${today}.csv`, buildCsv(), 'text/csv');
    if (ok) toast('CSV erstellt');
  }
  if (act === 'import') {
    const input = el.querySelector('#import-file');
    input.value = '';
    input.onchange = () => input.files[0] && handleImport(input.files[0], ctx);
    input.click();
  }

  if (act === 'opt-pol' || act === 'opt-hide') {
    const row = btn.closest('[data-opt]');
    const o = optList(row.dataset.kind).find((x) => x.id === row.dataset.opt);
    if (act === 'opt-pol') o.positive = !o.positive;
    else o.hidden = !o.hidden;
    store.saveSettings();
    ctx.render();
  }

  if (act === 'caf-del') {
    const id = btn.closest('[data-caf-type]').dataset.cafType;
    const idx = s.caffeineTypes.findIndex((t) => t.id === id);
    const [removed] = s.caffeineTypes.splice(idx, 1);
    store.saveSettings();
    ctx.render();
    toast(`${removed.name} entfernt`, { action: 'Rückgängig', onAction: () => { s.caffeineTypes.splice(idx, 0, removed); store.saveSettings(); ctx.render(); } });
  }

  if (act === 'delete-all') {
    const first = await openDialog({
      title: 'Alle Daten löschen?',
      body: '<p>Alle Tage, Check-ins, Mahlzeiten, To-dos und Einstellungen werden von diesem Gerät gelöscht.</p><p>Hast du vorher exportiert?</p>',
      actions: [{ value: 'cancel', label: 'Abbrechen' }, { value: 'next', label: 'Weiter', style: 'danger' }],
    });
    if (first.action !== 'next') return;
    const second = await openDialog({
      title: 'Letzte Bestätigung',
      body: '<p>Zum Bestätigen bitte <b>LÖSCHEN</b> eintippen.</p><input type="text" name="confirm" autocomplete="off" autocapitalize="characters" aria-label="Bestätigung">',
      actions: [{ value: 'cancel', label: 'Abbrechen' }, { value: 'ok', label: 'Endgültig löschen', style: 'danger' }],
    });
    const typed = String(new FormData(second.form).get('confirm') || '').trim().toUpperCase();
    if (second.action !== 'ok') return;
    if (typed !== 'LÖSCHEN') { toast('Nicht gelöscht: Bestätigung falsch eingegeben.'); return; }
    await store.clearAll();
    ctx.render();
    toast('Alle Daten wurden gelöscht.');
  }
}

export function onInput(e) {
  const t = e.target;
  const s = store.state.settings;
  if (t.dataset.set === 'defaultDose') {
    const v = Number(t.value.replace(',', '.'));
    if (v > 0) { s.defaultDose = v; store.saveSettings(); }
    return;
  }
  const optRowEl = t.closest('[data-opt]');
  if (optRowEl) {
    const o = optList(optRowEl.dataset.kind).find((x) => x.id === optRowEl.dataset.opt);
    if (t.value.trim()) { o.label = t.value.trim(); store.saveSettings(); }
    return;
  }
  const cafRow = t.closest('[data-caf-type]');
  if (cafRow) {
    const ct = s.caffeineTypes.find((x) => x.id === cafRow.dataset.cafType);
    if (t.dataset.field === 'name' && t.value.trim()) ct.name = t.value.trim();
    if (t.dataset.field === 'mg') {
      const v = Number(t.value.replace(',', '.'));
      if (!isNaN(v) && t.value.trim() !== '') ct.mg = v;
    }
    store.saveSettings();
  }
}

export function onSubmit(e, ctx) {
  const form = e.target;
  const s = store.state.settings;
  if (form.dataset.form === 'opt-add') {
    const label = form.elements.label.value.trim();
    if (!label) return;
    const kind = form.dataset.kind;
    const o = { id: uid(), label, positive: kind !== 'side', hidden: false };
    if (kind === 'effect') o.group = form.dataset.group;
    optList(kind).push(o);
    store.saveSettings();
    ctx.render();
    toast(`„${label}" hinzugefügt`);
  }
  if (form.dataset.form === 'caf-add') {
    const name = form.elements.name.value.trim();
    const mg = Number(form.elements.mg.value.replace(',', '.'));
    if (!name || !(mg >= 0) || form.elements.mg.value.trim() === '') { toast('Bitte Name und mg angeben.'); return; }
    s.caffeineTypes.push({ id: uid(), name, mg });
    store.saveSettings();
    ctx.render();
  }
}

