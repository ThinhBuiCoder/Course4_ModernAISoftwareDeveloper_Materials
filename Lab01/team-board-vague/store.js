// Board state and validation. Persists to a JSON file.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const STATUSES = ['todo', 'doing', 'done'];
const PRIORITIES = ['low', 'medium', 'high'];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function text(value, name, max, required = false) {
  if (typeof value !== 'string') throw new HttpError(400, `${name} must be text`);
  const trimmed = value.trim();
  if (required && !trimmed) throw new HttpError(400, `${name} is required`);
  if (trimmed.length > max) throw new HttpError(400, `${name} must be ${max} characters or fewer`);
  return trimmed;
}

function oneOf(value, name, allowed) {
  if (!allowed.includes(value)) throw new HttpError(400, `${name} must be one of: ${allowed.join(', ')}`);
  return value;
}

function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function createStore(file) {
  let state = { revision: 0, members: [], tasks: [] };

  // A corrupt file throws here on purpose, so it is never silently overwritten.
  if (fs.existsSync(file)) state = JSON.parse(fs.readFileSync(file, 'utf8'));

  // Apply a change to a copy, save it, and only then make it current.
  function commit(change) {
    const next = structuredClone(state);
    const result = change(next);
    next.revision += 1;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(next, null, 2));
    fs.renameSync(`${file}.tmp`, file);
    state = next;
    return result;
  }

  function findTask(draft, id) {
    const task = draft.tasks.find((t) => t.id === id);
    if (!task) throw new HttpError(404, 'Task not found');
    return task;
  }

  // Validate only the fields that were sent.
  function taskFields(draft, input) {
    const out = {};
    if ('title' in input) out.title = text(input.title, 'Title', 120, true);
    if ('description' in input) out.description = text(input.description, 'Description', 2000);
    if ('status' in input) out.status = oneOf(input.status, 'Status', STATUSES);
    if ('priority' in input) out.priority = oneOf(input.priority, 'Priority', PRIORITIES);
    if ('assigneeId' in input) {
      const id = input.assigneeId || null;
      if (id && !draft.members.some((m) => m.id === id)) throw new HttpError(400, 'Assignee is not a team member');
      out.assigneeId = id;
    }
    if ('due' in input) {
      const due = input.due || null;
      if (due && !isDate(due)) throw new HttpError(400, 'Due date must be a valid YYYY-MM-DD date');
      out.due = due;
    }
    return out;
  }

  return {
    getState: () => state,

    addTask(input) {
      return commit((draft) => {
        const task = {
          id: randomUUID(),
          description: '',
          status: 'todo',
          priority: 'medium',
          assigneeId: null,
          due: null,
          createdAt: new Date().toISOString(),
          ...taskFields(draft, { title: '', ...input }),
        };
        draft.tasks.push(task);
        return task;
      });
    },

    // `beforeId` reorders: a task id inserts before it, null moves to the end.
    updateTask(id, input) {
      return commit((draft) => {
        const task = findTask(draft, id);
        const statusChanged = 'status' in input && input.status !== task.status;
        Object.assign(task, taskFields(draft, input));
        if (statusChanged || 'beforeId' in input) {
          if (input.beforeId === id) return task;
          draft.tasks.splice(draft.tasks.indexOf(task), 1);
          const index = draft.tasks.findIndex((t) => t.id === input.beforeId);
          draft.tasks.splice(index === -1 ? draft.tasks.length : index, 0, task);
        }
        return task;
      });
    },

    deleteTask(id) {
      commit((draft) => {
        draft.tasks.splice(draft.tasks.indexOf(findTask(draft, id)), 1);
      });
    },

    addMember(input) {
      return commit((draft) => {
        const name = text(input.name, 'Name', 40, true);
        if (draft.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
          throw new HttpError(409, 'That member already exists');
        }
        const member = { id: randomUUID(), name };
        draft.members.push(member);
        return member;
      });
    },

    // Removing a member keeps their tasks and marks them unassigned.
    deleteMember(id) {
      commit((draft) => {
        const index = draft.members.findIndex((m) => m.id === id);
        if (index === -1) throw new HttpError(404, 'Member not found');
        draft.members.splice(index, 1);
        for (const task of draft.tasks) {
          if (task.assigneeId === id) task.assigneeId = null;
        }
      });
    },
  };
}

module.exports = { createStore, HttpError };
