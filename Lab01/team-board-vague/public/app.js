const COLUMNS = [['todo', 'To do'], ['doing', 'In progress'], ['done', 'Done']];

const $ = (selector) => document.querySelector(selector);
const board = $('#board');
const taskDialog = $('#task-dialog');
const taskForm = $('#task-form');
const teamDialog = $('#team-dialog');
const memberForm = $('#member-form');

let state = { revision: -1, members: [], tasks: [] };
let editing = null; // snapshot of the task being edited, or null for a new one
let draggedId = null;

// Always build nodes with textContent, so task text is never parsed as HTML.
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}

async function api(method, url, body) {
  const response = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = response.status === 204 ? null : await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function notify(message) {
  $('#notice').textContent = message;
  $('#notice').hidden = !message;
}

async function refresh() {
  const next = await api('GET', '/api/state');
  if (next.revision === state.revision) return;
  state = next;
  render();
}

function fillMembers(select, selected, extra) {
  const options = [...extra, ...state.members.map((m) => [m.id, m.name])];
  select.replaceChildren(...options.map(([value, label]) => new Option(label, value)));
  select.value = options.some(([value]) => value === selected) ? selected : options[0][0];
}

function today() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function card(task) {
  const member = state.members.find((m) => m.id === task.assigneeId);
  const overdue = task.due && task.status !== 'done' && task.due < today();
  const node = el('button', { type: 'button', className: `card ${task.priority}`, draggable: true },
    el('span', { className: 'card-title', textContent: task.title }),
    task.description && el('span', { className: 'card-description', textContent: task.description }),
    el('span', { className: 'meta' },
      el('span', { className: 'badge', textContent: task.priority }),
      task.due && el('span', {
        className: overdue ? 'badge overdue' : 'badge',
        textContent: `${overdue ? 'Overdue' : 'Due'} ${task.due}`,
      }),
      el('span', { className: 'assignee', textContent: member ? member.name : 'Unassigned' })));
  node.dataset.id = task.id;
  node.addEventListener('click', () => openTask(task));
  node.addEventListener('dragstart', (event) => {
    draggedId = task.id;
    event.dataTransfer.setData('text/plain', task.id);
    event.dataTransfer.effectAllowed = 'move';
  });
  node.addEventListener('dragend', () => { draggedId = null; });
  return node;
}

function column([status, label], tasks) {
  const list = el('div', { className: 'cards' }, ...tasks.map(card));
  if (!tasks.length) list.append(el('p', { className: 'empty', textContent: 'No tasks' }));
  const section = el('section', { className: 'column' },
    el('h2', {}, label, el('span', { className: 'count', textContent: tasks.length })),
    list);

  section.addEventListener('dragover', (event) => {
    if (!draggedId) return;
    event.preventDefault();
    section.classList.add('over');
  });
  section.addEventListener('dragleave', (event) => {
    if (!section.contains(event.relatedTarget)) section.classList.remove('over');
  });
  section.addEventListener('drop', async (event) => {
    event.preventDefault();
    section.classList.remove('over');
    const id = draggedId;
    draggedId = null;
    if (!id) return;
    // Insert before the first card whose middle is below the pointer.
    const before = [...list.querySelectorAll('.card')].find((node) => {
      const box = node.getBoundingClientRect();
      return node.dataset.id !== id && event.clientY < box.top + box.height / 2;
    });
    try {
      await api('PATCH', `/api/tasks/${id}`, { status, beforeId: before ? before.dataset.id : null });
      notify('');
      await refresh();
    } catch (error) {
      notify(error.message);
    }
  });
  return section;
}

function render() {
  const filter = $('#filter');
  fillMembers(filter, filter.value || 'all', [['all', 'Everyone'], ['none', 'Unassigned']]);

  const query = $('#search').value.trim().toLowerCase();
  const visible = state.tasks.filter((task) => {
    if (filter.value === 'none' && task.assigneeId) return false;
    if (!['all', 'none'].includes(filter.value) && task.assigneeId !== filter.value) return false;
    return `${task.title} ${task.description}`.toLowerCase().includes(query);
  });
  board.replaceChildren(...COLUMNS.map((c) => column(c, visible.filter((t) => t.status === c[0]))));

  $('#member-list').replaceChildren(...state.members.map((member) => {
    const remove = el('button', { type: 'button', className: 'danger', textContent: 'Remove' });
    remove.setAttribute('aria-label', `Remove ${member.name}`);
    remove.addEventListener('click', async () => {
      if (!confirm(`Remove ${member.name}? Their tasks will become unassigned.`)) return;
      await submit(memberForm, () => api('DELETE', `/api/members/${member.id}`));
    });
    return el('li', {}, el('span', { textContent: member.name }), remove);
  }));
}

// Run a change from a dialog and show any error inside it.
async function submit(form, action) {
  const error = form.querySelector('.error');
  error.textContent = '';
  try {
    await action();
    await refresh();
    return true;
  } catch (e) {
    error.textContent = e.message;
    return false;
  }
}

function formValues(task) {
  return {
    title: task?.title ?? '',
    description: task?.description ?? '',
    status: task?.status ?? 'todo',
    priority: task?.priority ?? 'medium',
    assigneeId: task?.assigneeId ?? '',
    due: task?.due ?? '',
  };
}

function openTask(task) {
  editing = task;
  const values = formValues(task);
  fillMembers(taskForm.elements.assigneeId, values.assigneeId, [['', 'Unassigned']]);
  for (const [name, value] of Object.entries(values)) taskForm.elements[name].value = value;
  taskForm.querySelector('.error').textContent = '';
  $('#task-heading').textContent = task ? 'Edit task' : 'New task';
  $('#delete-button').hidden = !task;
  taskDialog.showModal();
}

taskForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(taskForm));
  const saved = await submit(taskForm, () => {
    if (!editing) return api('POST', '/api/tasks', values);
    // Send only what changed, so a teammate's edits to other fields survive.
    const original = formValues(editing);
    const changes = Object.fromEntries(Object.entries(values).filter(([key, value]) => (
      value.replace(/\r\n/g, '\n') !== original[key]
    )));
    return api('PATCH', `/api/tasks/${editing.id}`, changes);
  });
  if (saved) taskDialog.close();
});

$('#delete-button').addEventListener('click', async () => {
  if (!confirm(`Delete "${editing.title}"?`)) return;
  if (await submit(taskForm, () => api('DELETE', `/api/tasks/${editing.id}`))) taskDialog.close();
});

memberForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = memberForm.elements.name;
  if (await submit(memberForm, () => api('POST', '/api/members', { name: input.value }))) input.value = '';
});

$('#new-button').addEventListener('click', () => openTask(null));
$('#team-button').addEventListener('click', () => {
  memberForm.querySelector('.error').textContent = '';
  teamDialog.showModal();
});
for (const button of document.querySelectorAll('[data-close]')) {
  button.addEventListener('click', () => button.closest('dialog').close());
}
$('#search').addEventListener('input', render);
$('#filter').addEventListener('change', render);

// The server announces each change; the browser reconnects on its own.
const events = new EventSource('/api/events');
events.onmessage = () => refresh().then(() => notify(''), (error) => notify(error.message));
events.onerror = () => notify('Connection lost. Reconnecting…');
