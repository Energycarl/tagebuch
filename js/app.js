/*
 * App-Start und Navigation.
 * Hält den gewählten Tab und das gewählte Datum (gilt für Heute und To-dos)
 * und leitet Ereignisse an die jeweilige Ansicht weiter.
 */
import * as store from './store.js';
import { logicalToday, addDays, fmtDate } from './util.js';
import { toast } from './ui.js';
import * as heute from './views/heute.js';
import * as todos from './views/todos.js';
import * as verlauf from './views/verlauf.js';
import * as einstellungen from './views/einstellungen.js';

const VIEWS = { heute, todos, verlauf, einstellungen };
const TITLES = { verlauf: 'Verlauf', einstellungen: 'Einstellungen' };
const DATED = new Set(['heute', 'todos']);

const main = document.getElementById('view');
const dateInput = document.getElementById('date-input');

/** Gemeinsamer Zustand, den alle Ansichten bekommen */
export const ctx = {
  tab: 'heute',
  date: logicalToday(),
  today: logicalToday(),
  render,
  setDate(key) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return;
    ctx.date = key;
    render();
  },
  setTab(tab) {
    ctx.tab = tab;
    render();
    window.scrollTo(0, 0);
  },
};

/** Aktuelle Ansicht neu aufbauen */
function render() {
  ctx.today = logicalToday();
  const view = VIEWS[ctx.tab];

  document.querySelectorAll('.tab').forEach((t) => {
    if (t.dataset.tab === ctx.tab) t.setAttribute('aria-current', 'page');
    else t.removeAttribute('aria-current');
  });

  // Kopfzeile: Datumswähler oder Seitentitel
  const dated = DATED.has(ctx.tab);
  document.getElementById('datebar').hidden = !dated;
  const title = document.getElementById('page-title');
  title.hidden = dated;
  title.textContent = TITLES[ctx.tab] || '';
  if (dated) {
    const rel = ctx.date === ctx.today ? 'Heute' : ctx.date === addDays(ctx.today, -1) ? 'Gestern' : ctx.date === addDays(ctx.today, 1) ? 'Morgen' : '';
    document.getElementById('date-label').textContent =
      (rel ? rel + ' · ' : '') + fmtDate(ctx.date, { weekday: 'short', day: 'numeric', month: 'short', ...(ctx.date.slice(0, 4) !== ctx.today.slice(0, 4) ? { year: 'numeric' } : {}) });
    dateInput.value = ctx.date;
    document.getElementById('today-btn').disabled = ctx.date === ctx.today;
  }

  document.getElementById('settings-dot').hidden = !store.exportOverdue();
  view.render(main, ctx);
}

/* ---------------- Ereignisse ---------------- */

document.querySelector('.tabbar').addEventListener('click', (e) => {
  const t = e.target.closest('[data-tab]');
  if (t) ctx.setTab(t.dataset.tab);
});

document.getElementById('datebar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-nav]');
  if (!b) return;
  if (b.dataset.nav === 'prev-day') ctx.setDate(addDays(ctx.date, -1));
  if (b.dataset.nav === 'next-day') ctx.setDate(addDays(ctx.date, 1));
  if (b.dataset.nav === 'today') ctx.setDate(logicalToday());
});
dateInput.addEventListener('change', () => dateInput.value && ctx.setDate(dateInput.value));

// Ereignisse im Inhaltsbereich an die aktive Ansicht weitergeben
for (const type of ['click', 'input', 'change', 'submit', 'pointerdown']) {
  main.addEventListener(type, (e) => {
    const name = type === 'pointerdown' ? 'onPointerDown' : 'on' + type[0].toUpperCase() + type.slice(1);
    const handler = VIEWS[ctx.tab][name];
    if (type === 'submit') e.preventDefault();
    handler?.(e, ctx);
  });
}

// Beim Verlassen/Wegwechseln sofort speichern
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') store.flush();
  else onResume();
});
window.addEventListener('pagehide', () => store.flush());

/** App kommt wieder in den Vordergrund: ist inzwischen ein neuer Tag? */
function onResume() {
  const now = logicalToday();
  if (now !== ctx.today) {
    if (ctx.date === ctx.today) ctx.date = now;   // war auf „Heute" -> mitwandern
    render();
    todos.checkCarryOver(ctx);
  }
}

/* ---------------- Start ---------------- */

async function start() {
  try {
    await store.init({ onSaveError: () => toast('Speichern fehlgeschlagen – bitte Daten exportieren.', { duration: 8000 }) });
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="card"><h2>Fehler beim Laden</h2><p>${String(e.message || e)}</p></div>`;
    return;
  }
  render();
  todos.checkCarryOver(ctx);

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service Worker nicht registriert', e));
  }
}

start();
