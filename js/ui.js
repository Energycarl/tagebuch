/*
 * Wiederverwendbare Oberflächen-Bausteine: Toast, Dialog, Segment-Knöpfe,
 * Chips, Datei speichern/teilen, Text kopieren.
 */
import { esc } from './util.js';

/* ---------------- Toast mit optionalem „Rückgängig" ---------------- */
let toastTimer = null;
export function toast(text, { action, onAction, duration = 5000 } = {}) {
  const el = document.getElementById('toast');
  const btn = document.getElementById('toast-action');
  document.getElementById('toast-text').textContent = text;
  btn.hidden = !action;
  btn.textContent = action || '';
  btn.onclick = () => { hide(); onAction?.(); };
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, duration);
  function hide() { el.hidden = true; clearTimeout(toastTimer); }
}

/* ---------------- Dialog ---------------- */
/**
 * Öffnet den Dialog. actions: [{ value, label, style }]
 * Liefert { action, form } – action ist der value des gedrückten Knopfs
 * (oder "" bei Abbruch), form ist das Formular zum Auslesen der Felder.
 */
export function openDialog({ title, body, actions, onOpen }) {
  const dlg = document.getElementById('dialog');
  const form = document.getElementById('dialog-form');
  document.getElementById('dialog-title').textContent = title;
  document.getElementById('dialog-body').innerHTML = body;
  document.getElementById('dialog-actions').innerHTML = actions.map((a) =>
    `<button class="btn ${a.style || ''}" value="${esc(a.value)}" formnovalidate>${esc(a.label)}</button>`).join('');
  dlg.returnValue = '';
  return new Promise((resolve) => {
    let done = false;
    const finish = (action) => {
      if (done) return;
      done = true;
      form.onsubmit = null;
      form.onkeydown = null;
      dlg.onclose = null;
      resolve({ action, form });
    };
    // Direkt beim Knopfdruck auflösen (das close-Ereignis kommt teils verzögert)
    form.onsubmit = (e) => finish(e.submitter?.value ?? '');
    // Enter in einem Textfeld löst die Hauptaktion (letzter Knopf) aus, nicht „Abbrechen"
    form.onkeydown = (e) => {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') {
        e.preventDefault();
        const value = actions[actions.length - 1].value;
        finish(value);
        dlg.close(value);
      }
    };
    // Schließen per Escape/Wischen: nur werten, wenn der Dialog wirklich zu ist
    dlg.onclose = () => { if (!dlg.open) finish(dlg.returnValue || ''); };
    dlg.showModal();
    onOpen?.(form);
  });
}

/** Einfache Ja/Nein-Abfrage */
export async function confirmDialog(title, text, okLabel = 'OK', okStyle = 'primary') {
  const { action } = await openDialog({
    title,
    body: `<p>${esc(text)}</p>`,
    actions: [{ value: 'cancel', label: 'Abbrechen' }, { value: 'ok', label: okLabel, style: okStyle }],
  });
  return action === 'ok';
}

/* ---------------- HTML-Bausteine ---------------- */

/**
 * Segment-Auswahl. Erneutes Antippen der aktiven Option hebt die Auswahl auf.
 * kind: "num" | "bool" | "str" – bestimmt, wie der Wert gespeichert wird.
 */
export function segment(path, options, current, kind = 'str', cls = '') {
  return `<div class="seg ${cls}" role="group">${options.map(([v, l]) => {
    const on = current != null && String(current) === String(v);
    return `<button type="button" class="seg-btn${on ? ' on' : ''}" aria-pressed="${on}" data-action="seg" data-path="${esc(path)}" data-kind="${kind}" data-value="${esc(v)}">${esc(l)}</button>`;
  }).join('')}</div>`;
}

export const SCALE5 = [[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']];
export const YESNO = [[true, 'Ja'], [false, 'Nein']];

export function parseVal(kind, v) {
  if (kind === 'num') return v === '' ? null : Number(v);
  if (kind === 'bool') return v === 'true';
  return v;
}

/** Aktive Markierung in einer Segment-Gruppe aktualisieren (ohne Neuaufbau) */
export function updateSeg(groupEl, value) {
  groupEl.querySelectorAll('.seg-btn').forEach((b) => {
    const on = value != null && b.dataset.value === String(value);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
  });
}

/** Chip für Mehrfachauswahl */
export function chip(option, selected, list) {
  const cls = option.tone || 'neg';   // pos = grün, mid = gelb, neg = rot
  return `<button type="button" class="chip ${cls}${selected ? ' on' : ''}${option.hidden ? ' was-hidden' : ''}" aria-pressed="${selected}" data-action="chip" data-list="${list}" data-id="${esc(option.id)}">${esc(option.label || '(ohne Namen)')}</button>`;
}

/** Wert aus einem Eingabefeld lesen */
export function readInput(el) {
  if (el.type === 'checkbox') return el.checked;
  if (el.dataset.kind === 'num') {
    const v = el.value.replace(',', '.').trim();
    return v === '' || isNaN(Number(v)) ? null : Number(v);
  }
  return el.value;
}

/* ---------------- Dateien & Zwischenablage ---------------- */

const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/**
 * Datei speichern. Auf dem iPhone über das Teilen-Menü („In Dateien sichern"),
 * sonst als normaler Download. Muss direkt aus einem Klick aufgerufen werden.
 * Liefert true, wenn gespeichert/geteilt wurde.
 */
export async function saveFile(filename, text, mime) {
  const blob = new Blob([text], { type: mime });
  try {
    const file = new File([blob], filename, { type: mime });
    if (isIOS() && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] });
      return true;
    }
  } catch (e) {
    if (e?.name === 'AbortError') return false;   // Teilen abgebrochen
    console.warn('Teilen fehlgeschlagen, nutze Download', e);
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

/** Text in die Zwischenablage kopieren. fallbackEl: sichtbares Textfeld für alte Browser. */
export async function copyText(text, fallbackEl) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    if (!fallbackEl) return false;
    fallbackEl.focus();
    fallbackEl.select();
    fallbackEl.setSelectionRange(0, text.length);
    try { return document.execCommand('copy'); } catch { return false; }
  }
}
