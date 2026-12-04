const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');

let dir;
let dataFile;
let server;
let base;

async function start() {
  server = createServer(dataFile);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
}

async function stop() {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}

async function call(method, url, body) {
  const response = await fetch(base + url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}

const titles = async () => (await call('GET', '/api/state')).body.tasks.map((t) => t.title);

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-'));
  dataFile = path.join(dir, 'board.json');
  await start();
});

afterEach(async () => {
  await stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('creates, edits and deletes a task', async () => {
  const created = await call('POST', '/api/tasks', { title: '  Ship it  ' });
  assert.equal(created.status, 201);
  assert.equal(created.body.title, 'Ship it');
  assert.equal(created.body.status, 'todo');

  const updated = await call('PATCH', `/api/tasks/${created.body.id}`, { status: 'done' });
  assert.equal(updated.body.status, 'done');
  assert.equal(updated.body.title, 'Ship it');

  assert.equal((await call('DELETE', `/api/tasks/${created.body.id}`)).status, 204);
  assert.deepEqual(await titles(), []);
});

test('reorders tasks', async () => {
  await call('POST', '/api/tasks', { title: 'A' });
  await call('POST', '/api/tasks', { title: 'B' });
  const c = (await call('POST', '/api/tasks', { title: 'C' })).body;
  const [a] = (await call('GET', '/api/state')).body.tasks;

  await call('PATCH', `/api/tasks/${c.id}`, { beforeId: a.id });
  assert.deepEqual(await titles(), ['C', 'A', 'B']);

  await call('PATCH', `/api/tasks/${c.id}`, { beforeId: null });
  assert.deepEqual(await titles(), ['A', 'B', 'C']);
});

test('removing a member unassigns their tasks', async () => {
  const member = (await call('POST', '/api/members', { name: 'Sam' })).body;
  await call('POST', '/api/tasks', { title: 'Review', assigneeId: member.id });
  assert.equal((await call('POST', '/api/members', { name: 'sam' })).status, 409);

  await call('DELETE', `/api/members/${member.id}`);
  const { body } = await call('GET', '/api/state');
  assert.equal(body.tasks[0].assigneeId, null);
});

test('rejects bad input without changing anything', async () => {
  for (const input of [
    {},
    { title: '   ' },
    { title: 'x'.repeat(121) },
    { title: 'x', status: 'nope' },
    { title: 'x', priority: 'urgent' },
    { title: 'x', assigneeId: 'ghost' },
    { title: 'x', due: '2026-02-30' },
  ]) {
    assert.equal((await call('POST', '/api/tasks', input)).status, 400, JSON.stringify(input));
  }
  const form = await fetch(`${base}/api/tasks`, { method: 'POST', body: '{"title":"x"}' });
  assert.equal(form.status, 415);
  assert.equal((await call('PATCH', '/api/tasks/missing', { title: 'x' })).status, 404);
  assert.equal((await call('GET', '/api/state')).body.revision, 0);
});

test('keeps data after a restart', async () => {
  await call('POST', '/api/tasks', { title: 'Persist me' });
  await stop();
  await start();
  assert.deepEqual(await titles(), ['Persist me']);
});

test('announces changes to connected browsers', async () => {
  const response = await fetch(`${base}/api/events`);
  const reader = response.body.getReader();
  const read = async () => new TextDecoder().decode((await reader.read()).value);
  assert.match(await read(), /data: 0/);

  await call('POST', '/api/tasks', { title: 'Hello' });
  assert.match(await read(), /data: 1/);
  await reader.cancel();
});

test('serves the page and nothing outside it', async () => {
  const page = await fetch(base);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Team Board/);
  assert.equal((await fetch(`${base}/server.js`)).status, 404);
});
