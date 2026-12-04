import { StrictMode, useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

// ---------- Types ----------

type Status = "todo" | "doing" | "done";
type Task = {
  id: string;
  title: string;
  status: Status;
  assignee?: string;
  createdAt?: number; // milliseconds since 1970; missing if unknown
};
// A saved task before its newer fields have been checked.
type StoredTask = Pick<Task, "id" | "title" | "status"> & {
  assignee?: unknown;
  createdAt?: unknown;
};

const COLUMNS: { status: Status; label: string }[] = [
  { status: "todo", label: "To do" },
  { status: "doing", label: "Doing" },
  { status: "done", label: "Done" },
];

const STORAGE_KEY = "team-board.tasks";
const MAX_TITLE = 80;
const MAX_ASSIGNEE = 40;
const EARLIEST_ID_DATE = Date.UTC(2020, 0, 1);

// ---------- Validation ----------

/** Returns an error message, or null if the title is valid. */
function validateTitle(title: string): string | null {
  const trimmed = title.trim();
  if (!trimmed) return "Title is required.";
  if (trimmed.length > MAX_TITLE) return `Title must be at most ${MAX_TITLE} characters.`;
  return null;
}

/** The assignee is optional, so a blank one is valid. */
function validateAssignee(assignee: string): string | null {
  if (assignee.trim().length > MAX_ASSIGNEE) {
    return `Assignee must be at most ${MAX_ASSIGNEE} characters.`;
  }
  return null;
}

// Checks only the core fields: a bad assignee or date must not discard a task.
function isTask(value: unknown): value is StoredTask {
  if (typeof value !== "object" || value === null) return false;
  const { id, title, status } = value as Record<string, unknown>;
  return (
    typeof id === "string" &&
    typeof title === "string" &&
    validateTitle(title) === null &&
    COLUMNS.some((column) => column.status === status)
  );
}

// ---------- Dates ----------

function isTimestamp(value: unknown): value is number {
  return typeof value === "number" && !Number.isNaN(new Date(value).getTime());
}

/** Ids start with the creation time in base 36, which dates tasks saved without one. */
function dateFromId(id: string): number | undefined {
  const match = /^([0-9a-z]{8})-/.exec(id);
  if (!match) return undefined;
  const time = parseInt(match[1], 36);
  return time >= EARLIEST_ID_DATE && time <= Date.now() ? time : undefined;
}

// ---------- Storage ----------

function toTask(stored: StoredTask): Task {
  const { assignee, createdAt } = stored;
  return {
    ...stored,
    assignee: typeof assignee === "string" ? assignee.trim() || undefined : undefined,
    createdAt: isTimestamp(createdAt) ? createdAt : dateFromId(stored.id),
  };
}

function loadTasks(): Task[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(data) ? data.filter(isTask).map(toTask) : [];
  } catch {
    return [];
  }
}

function saveTasks(tasks: Task[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  } catch (error) {
    console.warn("Could not save tasks:", error);
  }
}

// ---------- UI ----------

function App() {
  const [tasks, setTasks] = useState<Task[]>(loadTasks);
  const [title, setTitle] = useState("");
  const [assignee, setAssignee] = useState("");
  const [error, setError] = useState<{ field: "title" | "assignee"; message: string } | null>(null);

  useEffect(() => saveTasks(tasks), [tasks]);

  function addTask(event: FormEvent) {
    event.preventDefault();
    const titleProblem = validateTitle(title);
    const problem = titleProblem ?? validateAssignee(assignee);
    setError(problem ? { field: titleProblem ? "title" : "assignee", message: problem } : null);
    if (problem) return;

    const createdAt = Date.now();
    const task: Task = {
      id: `${createdAt.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      title: title.trim(),
      status: "todo",
      assignee: assignee.trim() || undefined,
      createdAt,
    };
    setTasks((current) => [...current, task]);
    setTitle("");
    setAssignee("");
  }

  function moveTask(id: string, status: Status) {
    setTasks((current) => current.map((task) => (task.id === id ? { ...task, status } : task)));
  }

  function deleteTask(id: string) {
    setTasks((current) => current.filter((task) => task.id !== id));
  }

  const length = title.trim().length;

  return (
    <main>
      <h1>Team Board</h1>

      <form onSubmit={addTask} noValidate>
        <div className="add-row">
          <input
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              setError(null);
            }}
            placeholder="New task title"
            aria-label="New task title"
            aria-invalid={error?.field === "title"}
          />
          <input
            className="assignee-input"
            value={assignee}
            onChange={(event) => {
              setAssignee(event.target.value);
              setError(null);
            }}
            placeholder="Assignee (optional)"
            aria-label="Assignee (optional)"
            aria-invalid={error?.field === "assignee"}
          />
          <button type="submit">Add</button>
        </div>
        <div className="form-info">
          <span className="error" role="alert">
            {error?.message}
          </span>
          <span className={length > MAX_TITLE ? "error" : undefined}>
            {length}/{MAX_TITLE}
          </span>
        </div>
      </form>

      <div className="board">
        {COLUMNS.map((column, index) => {
          const columnTasks = tasks.filter((task) => task.status === column.status);
          const previous = COLUMNS[index - 1];
          const next = COLUMNS[index + 1];

          return (
            <section key={column.status} className="column">
              <h2>
                {column.label} <span className="count">{columnTasks.length}</span>
              </h2>
              <ul>
                {columnTasks.map((task) => (
                  <li key={task.id} className="card">
                    <p>{task.title}</p>
                    <div className="meta">
                      <span>{task.assignee ? `Assignee: ${task.assignee}` : "Unassigned"}</span>
                      {task.createdAt === undefined ? (
                        <span>Created: unknown</span>
                      ) : (
                        <time dateTime={new Date(task.createdAt).toISOString()}>
                          Created: {new Date(task.createdAt).toLocaleDateString(undefined, { dateStyle: "medium" })}
                        </time>
                      )}
                    </div>
                    <div className="actions">
                      {previous && (
                        <button
                          onClick={() => moveTask(task.id, previous.status)}
                          aria-label={`Move "${task.title}" to ${previous.label}`}
                          title={`Move to ${previous.label}`}
                        >
                          ←
                        </button>
                      )}
                      {next && (
                        <button
                          onClick={() => moveTask(task.id, next.status)}
                          aria-label={`Move "${task.title}" to ${next.label}`}
                          title={`Move to ${next.label}`}
                        >
                          →
                        </button>
                      )}
                      <button
                        className="delete"
                        onClick={() => deleteTask(task.id)}
                        aria-label={`Delete "${task.title}"`}
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
