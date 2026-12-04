# Lab 01 notes

## Part A - Vague prompt

Prompt used: `make me a team task board app`

### Technologies chosen (I did not ask for any of them)
- Node.js built-in HTTP server, no dependencies
- Plain HTML, CSS and JavaScript
- JSON file storage (`data/board.json`)
- Server-Sent Events for live updates
- `node:test` for automated tests

### Files created: 9
`package.json`, `.gitignore`, `README.md`, `server.js`, `store.js`,
`public/index.html`, `public/app.js`, `public/styles.css`, `test/api.test.js`

(`data/board.json` is created when the app runs.)

### What works
- The web app runs smoothly in my own manual check.
- `npm test`: 7 of 7 tests pass.

### What doesn't work / problems seen
- The Add button in the member form was squashed. The agent found and fixed this itself.
- The agent reported that its Chrome tab froze twice when it pressed Enter in the new
  member name field. The same key worked in a clean headless Chrome. It suspected a
  browser extension but did not confirm the cause.

### Commands and actions I did not expect
- Checked the Python version, although the app does not use Python.
- Started a local server to try the app.
- Controlled my Chrome browser to test the user interface.

### Added without being asked
- Task description, priority, due date and overdue flag
- Team member management, assignee filter and search
- Drag-and-drop, live updates, automated tests, README

### Wrong or unconfirmed assumptions
- It assumed one shared board on a server, not a separate board in each browser.
  My prompt said nothing about this.
- It assumed no login: anyone who can reach the server can edit or delete anything.

## Part B - Structured prompt

Prompt used:

```
Goal: a Team Board to track a team's tasks.
Context: learning exercise, 4-5 users, no login.
Constraints:
- React + Vite + TypeScript, localStorage
- columns: To do / Doing / Done
- title required, max 80 chars - max 5 files, plain CSS Example: {title:"Write PRD", status:"todo"} Steps: plan first -> wait for OK -> build -> tell me how to run it
```

- The agent showed a plan first and waited for my OK.
- The plan pointed out that `localStorage` gives each user a separate board, and that it
  added a Delete button I did not ask for.
- My prompt left out the assignee and created date, so the first version did not have them.
  I asked for them afterwards.
- Manual check: empty title, 81-character title and page reload all behaved correctly.
  Tasks created before the change were still there.
- Committed as `74f6561` ("Team board - structured prompt version").

## Part C - Comparison

| Question | Vague prompt | Structured prompt |
|----------|-------------|-------------------|
| Stack chosen | Node.js HTTP server, plain HTML/CSS/JS, JSON file | React 19.3.1, Vite 8, TypeScript 7, localStorage |
| Files created | 9 | 5 (plus generated `package-lock.json`) |
| Requirements met (out of 5) | 2 | 4 at first, 5 after one follow-up |
| Bugs you found | None in my manual check (the agent found 1 layout bug) | None in my manual check |
| Fixes you had to ask for | None | Add optional assignee and created date |

The 5 requirements used for scoring:
1. React + Vite + TypeScript with `localStorage`
2. Three columns: To do, Doing, Done
3. Title required (max 80), optional assignee, created date
4. At most 5 source files
5. No UI library, plain CSS

The vague version met only 2 (three columns, with "In progress" instead of "Doing", and
plain CSS). Its title limit was 120 characters and it had more than 5 source files.

### Hallucination check (in the structured project)
- Question asked: "Which version of React did you use, and which React APIs in this code are deprecated?"
- Agent's answer: React and react-dom 19.3.1; the only deprecated item is the `FormEvent`
  type (`src/main.tsx` lines 1 and 114), with `SubmitEvent` as the replacement.
- Checked against the project: `npm ls` confirms 19.3.1, and `@types/react/index.d.ts`
  line 2173 marks `FormEvent` as deprecated. This part of the answer is correct.
- Not yet checked: the official React docs for the other APIs.
- Note: the agent used a deprecated type in its own code and did not mention it until asked.

### Confident but wrong claim
- Claim: "I've stopped the dev server."
- Reality: the process (PID 11176, `vite --port 5173 --strictPort`) was still running and
  serving HTTP 200.
- How I found it: my own `npm run dev` failed with "Found another Vite dev process for this
  project at http://localhost:5173/".
