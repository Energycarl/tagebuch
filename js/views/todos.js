/*
 * Tab „To-dos": Liste für den gewählten Tag und eine dauerhafte Liste „Allgemein".
 * Sortierung: unerledigt vor erledigt, dann Priorität, dann Erstellzeit.
 * Unerledigte Aufgaben vergangener Tage werden beim Öffnen eines neuen Tages
 * zur Übernahme angeboten.
 */
import * as store from '../store.js';
import { esc, uid, fmtDate, addDays, logicalToday } from '../util.js';
import { openDialog, toast } from '../ui.js';
import { PRIOS, PRIO_RANK } from '../defaults.js';

const prioLabel = (p) => (PRIOS.find(([v]) => v === p) || [, 'mittel'])[1];

function sortTodos(list) {
  return [...list].sort((a, b) => (a.done - b.done) || (PRIO_RANK[a.prio] - PRIO_RANK[b.prio]) || (a.createdAt - b.createdAt));
}

export function render(el, ctx) {
  const all = store.state.todos;
  const dayList = sortTodos(all.filter((t) => t.list === 'day' && t.date === ctx.date));
  const general = sortTodos(all.filter((t) => t.list === 'general'));
  const dayTitle = ctx.date === ctx.today ? 'Heute' : fmtDate(ctx.date, { weekday: 'long', day: 'numeric', month: 'long' });
  const open = (l) => l.filter((t) => !t.done).length;

  el.innerHTML = `
    <section class="card">
      <h2>${esc(dayTitle)} <span class="num">${open(dayList)} offen</span></h2>
      ${addForm('day')}
      ${dayList.length ? `<ul class="todos">${dayList.map((t) => todoHtml(t)).join('')}</ul>` : '<p class="empty">Keine Aufgaben für diesen Tag.</p>'}
    </section>
    <section class="card">
      <h2>Allgemein <span class="num">${open(general)} offen</span></h2>
      ${addForm('general')}
      ${general.length ? `<ul class="todos">${general.map((t) => todoHtml(t, ctx)).join('')}</ul>` : '<p class="empty">Keine dauerhaften Aufgaben.</p>'}
    </section>
  `;
}

function addForm(list) {
  return `<form class="todo-add" data-list="${list}">
    <input type="text" name="title" placeholder="Neue Aufgabe" enterkeyhint="done" autocomplete="off" aria-label="Neue Aufgabe">
    <select name="prio" aria-label="Priorität">${PRIOS.map(([v, l]) => `<option value="${v}" ${v === 'mid' ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <button class="btn primary" aria-label="Hinzufügen">+</button>
  </form>`;
}

function todoHtml(t, ctx) {
  const toToday = ctx && !t.done
    ? `<button type="button" class="mini-btn" data-action="to-day" title="In die Tagesliste verschieben">→ ${ctx.date === ctx.today ? 'Heute' : 'Tag'}</button>` : '';
  return `<li class="todo p-${t.prio}${t.done ? ' done' : ''}" data-id="${esc(t.id)}">
    <button type="button" class="todo-check" data-action="toggle" aria-label="${t.done ? 'Als offen markieren' : 'Als erledigt markieren'}"><i>✓</i></button>
    <button type="button" class="todo-main" data-action="toggle">
      <div class="todo-title">${esc(t.title)}<span class="prio-tag p-${t.prio}">${prioLabel(t.prio)}</span></div>
      ${t.note ? `<div class="todo-note">${esc(t.note)}</div>` : ''}
    </button>
    ${toToday}
    <button type="button" class="icon-btn" data-action="edit" aria-label="Bearbeiten">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>
    </button>
  </li>`;
}

/* ---------------- Ereignisse ---------------- */

export function onSubmit(e, ctx) {
  const form = e.target.closest('form.todo-add');
  if (!form) return;
  const title = form.elements.title.value.trim();
  if (!title) { form.elements.title.focus(); return; }
  const list = form.dataset.list;
  store.state.todos.push({
    id: uid(), title, prio: form.elements.prio.value, note: '', done: false,
    list, date: list === 'day' ? ctx.date : null, createdAt: Date.now(),
  });
  store.saveTodos();
  ctx.render();
  // Fokus bleibt im Feld, damit mehrere Aufgaben schnell nacheinander gehen
  document.querySelector(`form.todo-add[data-list="${list}"] input`)?.focus();
}

export async function onClick(e, ctx) {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const id = btn.closest('[data-id]')?.dataset.id;
  const todos = store.state.todos;
  const t = todos.find((x) => x.id === id);
  if (!t) return;

  if (btn.dataset.action === 'toggle') {
    t.done = !t.done;
    store.saveTodos();
    ctx.render();
  }

  if (btn.dataset.action === 'to-day') {
    t.list = 'day';
    t.date = ctx.date;
    store.saveTodos();
    ctx.render();
    toast(`„${t.title}" verschoben`, { action: 'Rückgängig', onAction: () => { t.list = 'general'; t.date = null; store.saveTodos(); ctx.render(); } });
  }

  if (btn.dataset.action === 'edit') editDialog(t, ctx);
}

async function editDialog(t, ctx) {
  const { action, form } = await openDialog({
    title: 'Aufgabe bearbeiten',
    body: `
      <label class="field"><span>Titel</span><input type="text" name="title" value="${esc(t.title)}"></label>
      <div class="field"><span>Priorität</span>
        <div class="seg tall">${PRIOS.map(([v, l]) => `<label class="seg-btn"><input type="radio" name="prio" value="${v}" ${t.prio === v ? 'checked' : ''}>${l}</label>`).join('')}</div></div>
      <div class="field"><span>Liste</span>
        <div class="seg tall">
          <label class="seg-btn"><input type="radio" name="list" value="day" ${t.list === 'day' ? 'checked' : ''}>Tag</label>
          <label class="seg-btn"><input type="radio" name="list" value="general" ${t.list === 'general' ? 'checked' : ''}>Allgemein</label>
        </div></div>
      <label class="field"><span>Notiz (optional)</span><textarea name="note" rows="3">${esc(t.note)}</textarea></label>`,
    actions: [
      { value: 'delete', label: 'Löschen', style: 'danger-text' },
      { value: 'cancel', label: 'Abbrechen' },
      { value: 'save', label: 'Speichern', style: 'primary' },
    ],
  });
  const todos = store.state.todos;
  if (action === 'save') {
    const f = new FormData(form);
    const title = String(f.get('title') || '').trim();
    if (title) t.title = title;
    t.prio = f.get('prio') || t.prio;
    t.note = String(f.get('note') || '').trim();
    const list = f.get('list') || t.list;
    if (list !== t.list) {
      t.list = list;
      t.date = list === 'day' ? ctx.date : null;
    }
    store.saveTodos();
    ctx.render();
  } else if (action === 'delete') {
    const idx = todos.indexOf(t);
    todos.splice(idx, 1);
    store.saveTodos();
    ctx.render();
    toast('Aufgabe gelöscht', { action: 'Rückgängig', onAction: () => { todos.splice(idx, 0, t); store.saveTodos(); ctx.render(); } });
  }
}

/**
 * Beim ersten Öffnen eines neuen Tages: unerledigte Aufgaben früherer Tage
 * zur Übernahme anbieten (abgelehnte werden nicht erneut angeboten).
 */
export async function checkCarryOver(ctx) {
  const today = logicalToday();
  const meta = store.state.meta;
  if (meta.carryPromptFor === today) return;
  meta.carryPromptFor = today;
  store.saveMeta();

  const candidates = store.state.todos.filter((t) => t.list === 'day' && !t.done && t.date && t.date < today && !t.carryDeclined)
    .sort((a, b) => (b.date.localeCompare(a.date)) || (PRIO_RANK[a.prio] - PRIO_RANK[b.prio]));
  if (!candidates.length) return;

  const yesterday = addDays(today, -1);
  const { action, form } = await openDialog({
    title: 'Offene Aufgaben übernehmen?',
    body: `<p class="hint" style="margin-top:0">Diese Aufgaben sind noch nicht erledigt. Ausgewählte kommen auf die Liste für heute.</p>
      <ul class="check-list">${candidates.map((t) => `<li><label><input type="checkbox" name="take" value="${esc(t.id)}" checked>
        <span>${esc(t.title)} <span class="prio-tag p-${t.prio}">${prioLabel(t.prio)}</span>
        ${t.date !== yesterday ? `<span class="muted"> · ${esc(fmtDate(t.date))}</span>` : ''}</span></label></li>`).join('')}</ul>`,
    actions: [{ value: 'no', label: 'Nicht übernehmen' }, { value: 'yes', label: 'Übernehmen', style: 'primary' }],
  });
  const chosen = action === 'yes' ? new Set(new FormData(form).getAll('take')) : new Set();
  let moved = 0;
  for (const t of candidates) {
    if (chosen.has(t.id)) { t.date = today; moved++; } else t.carryDeclined = true;
  }
  store.saveTodos();
  if (ctx.tab === 'todos' || moved) ctx.render();
  if (moved) toast(`${moved} Aufgabe${moved > 1 ? 'n' : ''} übernommen`);
}
