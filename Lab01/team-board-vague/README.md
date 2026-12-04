# Team Board

A small shared task board. No dependencies to install; needs Node 18 or newer.

```
npm start      # http://127.0.0.1:3000
npm test
```

## Features

- Three columns: To do, In progress, Done
- Tasks with title, description, assignee, priority and due date (overdue ones are flagged)
- Drag cards between columns or to reorder them; or change status in the edit dialog
- Team member list, search, and filter by assignee
- Changes appear live in every open browser
- Data is saved to `data/board.json`

## Sharing with your team

By default only your own computer can reach the board. To open it to your local network (PowerShell):

```
$env:HOST = '0.0.0.0'; npm start
```

Teammates then visit `http://<your-ip>:3000`.

**There is no login.** Anyone who can reach the server can edit or delete anything, so use it only on a
network you trust and do not expose it to the internet.

## Settings

| Variable    | Default           |
| ----------- | ----------------- |
| `PORT`      | `3000`            |
| `HOST`      | `127.0.0.1`       |
| `DATA_FILE` | `data/board.json` |
