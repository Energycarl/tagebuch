/*
 * Tab „To-dos": Liste für den gewählten Tag und eine dauerhafte Liste „Allgemein".
 * Sortierung: unerledigt vor erledigt, dann Priorität, dann eigene Reihenfolge.
 *
 * Verschieben: Stift-Symbol gedrückt halten und ziehen (nur innerhalb derselben
 * Prioritätsstufe). Kurz antippen öffnet „Bearbeiten".
 * Offene Aufgaben der Tagesliste werden von oben nach unten nummeriert.
 *
 * Unerledigte Aufgaben vergangener Tage werden beim Öffnen eines neuen Tages
 * zur Übernahme angeboten.
 */
import * as store from '../store.js';
import { esc, uid, fmtDate, addDays, logicalToday } from '../util.js';
import { openDialog, toast } from '../ui.js';
import { PRIOS, PRIO_RANK } from '../defaults.js';

const prioLabel = (p) => (PRIOS.find(([v]) => v === p) || [, 'mittel'])[1];
let suppressClick = false;   // verhindert „Bearbeiten" direkt nach dem Ziehen

function sortTodos(list) {
  return [...list].sort((a, b) => (a.done - b.done) || (PRIO_RANK[a.prio] - PRIO_RANK[b.prio]) || (a.order - b.order) || (a.createdAt - b.createdAt));
}

const nextOrder = () => Math.max(0, ...store.state.todos.map((t) => t.order || 0)) + 1;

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
      ${dayList.length ? `<ul class="todos" data-list="day">${dayList.map((t, i) => todoHtml(t, ctx, t.done ? null : i + 1)).join('')}</ul>` : '<p class="empty">Keine Aufgaben für diesen Tag.</p>'}
    </section>
    <section class="card">
      <h2>Allgemein <span class="num">${open(general)} offen</span></h2>
      ${addForm('general')}
      ${general.length ? `<ul class="todos" data-list="general">${general.map((t) => todoHtml(t, ctx, null)).join('')}</ul>` : '<p class="empty">Keine dauerhaften Aufgaben.</p>'}
    </section>
    ${dayList.length + general.length > 1 ? '<p class="hint" style="text-align:center">Zum Verschieben das Stift-Symbol gedrückt halten und ziehen.</p>' : ''}
  `;
}

function addForm(list) {
  return `<form class="todo-add" data-list="${list}">
    <input type="text" name="title" placeholder="Neue Aufgabe" enterkeyhint="done" autocomplete="off" aria-label="Neue Aufgabe">
    <select name="prio" aria-label="Priorität">${PRIOS.map(([v, l]) => `<option value="${v}" ${v === 'mid' ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <button class="btn primary" aria-label="Hinzufügen">+</button>
  </form>`;
}

/** num: laufende Nummer (nur offene Aufgaben der Tagesliste), sonst null */
function todoHtml(t, ctx, num) {
  const toDay = t.list === 'general' && !t.done
    ? `<button type="button" class="mini-btn" data-action="to-day" title="In die Tagesliste verschieben">→ ${ctx.date === ctx.today ? 'Heute' : 'Tag'}</button>` : '';
  return `<li class="todo p-${t.prio}${t.done ? ' done' : ''}" data-id="${esc(t.id)}" data-group="${t.done ? 'done' : t.prio}">
    <button type="button" class="todo-check" data-action="toggle" aria-label="${t.done ? 'Als offen markieren' : 'Als erledigt markieren'}"><i>✓</i></button>
    <button type="button" class="todo-main" data-action="toggle">
      <div class="todo-title">${num ? `<span class="todo-num">${num}.</span>` : ''}${esc(t.title)}<span class="prio-tag p-${t.prio}">${prioLabel(t.prio)}</span></div>
      ${t.note ? `<div class="todo-note">${esc(t.note)}</div>` : ''}
    </button>
    ${toDay}
    <button type="button" class="icon-btn todo-handle" data-action="edit" aria-label="Bearbeiten (gedrückt halten und ziehen zum Verschieben)">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>
    </button>
  </li>`;
}

/* ---------------- Ziehen zum Sortieren ---------------- */

/**
 * Stift gedrückt halten und ziehen: Die Aufgabe tauscht live mit Nachbarn
 * derselben Prioritätsstufe. Beim Loslassen wird die neue Reihenfolge gespeichert.
 */
export function onPointerDown(e, ctx) {
  const handle = e.target.closest('.todo-handle');
  if (!handle || e.button > 0) return;
  const li = handle.closest('.todo');
  if (li.dataset.group === 'done') return;   // erledigte Aufgaben nicht ziehen
  const ul = li.parentElement;
  const group = li.dataset.group;
  const pointerId = e.pointerId;
  const startY = e.clientY;
  let shift = 0;          // wie weit sich die natürliche Position durch Tauschen verschoben hat
  let dragging = false;
  try { handle.setPointerCapture(pointerId); } catch { /* egal */ }

  const sameGroup = (node) => node && node.dataset.group === group;

  const move = (ev) => {
    if (ev.pointerId !== pointerId) return;
    const dy = ev.clientY - startY;
    if (!dragging) {
      if (Math.abs(dy) < 6) return;
      dragging = true;
      li.classList.add('dragging');
      document.body.classList.add('is-dragging');
    }
    ev.preventDefault();
    const prev = li.previousElementSibling;
    const next = li.nextElementSibling;
    if (sameGroup(prev)) {
      const r = prev.getBoundingClientRect();
      if (ev.clientY < r.top + r.height / 2) { ul.insertBefore(li, prev); shift -= r.height; }
    }
    if (sameGroup(next)) {
      const r = next.getBoundingClientRect();
      if (ev.clientY > r.top + r.height / 2) { ul.insertBefore(next, li); shift += r.height; }
    }
    // Innerhalb der Gruppe bleiben: nicht über die erste/letzte Aufgabe hinaus ziehen
    let offset = dy - shift;
    if (!sameGroup(li.previousElementSibling)) offset = Math.max(offset, 0);
    if (!sameGroup(li.nextElementSibling)) offset = Math.min(offset, 0);
    li.style.transform = `translateY(${offset}px)`;
  };

  const up = (ev) => {
    if (ev.pointerId !== pointerId) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    document.body.classList.remove('is-dragging');
    if (!dragging) return;   // nur getippt -> click öffnet „Bearbeiten"
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 400);
    // Neue Reihenfolge = Reihenfolge im Bildschirm (für die ganze Liste)
    [...ul.children].forEach((node, i) => {
      const t = store.state.todos.find((x) => x.id === node.dataset.id);
      if (t) t.order = i;
    });
    store.saveTodos();
    ctx.render();
  };

  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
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
    list, date: list === 'day' ? ctx.date : null, createdAt: Date.now(), order: nextOrder(),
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
  const t = store.state.todos.find((x) => x.id === id);
  if (!t) return;

  if (btn.dataset.action === 'toggle') {
    t.done = !t.done;
    store.saveTodos();
    ctx.render();
  }

  if (btn.dataset.action === 'to-day') {
    const oldOrder = t.order;
    t.list = 'day';
    t.date = ctx.date;
    t.order = nextOrder();
    store.saveTodos();
    ctx.render();
    toast(`„${t.title}" verschoben`, { action: 'Rückgängig', onAction: () => { t.list = 'general'; t.date = null; t.order = oldOrder; store.saveTodos(); ctx.render(); } });
  }

  if (btn.dataset.action === 'edit' && !suppressClick) editDialog(t, ctx);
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
    const prio = f.get('prio') || t.prio;
    if (prio !== t.prio) { t.prio = prio; t.order = nextOrder(); }   // neue Stufe: unten einreihen
    t.note = String(f.get('note') || '').trim();
    const list = f.get('list') || t.list;
    if (list !== t.list) {
      t.list = list;
      t.date = list === 'day' ? ctx.date : null;
      t.order = nextOrder();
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
    .sort((a, b) => (b.date.localeCompare(a.date)) || (PRIO_RANK[a.prio] - PRIO_RANK[b.prio]) || (a.order - b.order));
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
