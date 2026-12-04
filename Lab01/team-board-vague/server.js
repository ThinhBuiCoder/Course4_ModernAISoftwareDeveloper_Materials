// HTTP server: static files, JSON API, and live updates (Server-Sent Events).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createStore, HttpError } = require('./store');

const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
};

function readJson(req) {
  // Requiring JSON also stops other websites from posting forms to this server.
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) {
    return Promise.reject(new HttpError(415, 'Content-Type must be application/json'));
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 20_000) reject(new HttpError(413, 'Request is too large'));
      else chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('not an object');
        resolve(body);
      } catch {
        reject(new HttpError(400, 'Body must be a JSON object'));
      }
    });
    req.on('error', reject);
  });
}

function send(res, status, data) {
  if (data === undefined) {
    res.writeHead(status).end();
    return;
  }
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function createServer(dataFile) {
  const store = createStore(dataFile);
  const clients = new Set();

  const broadcast = () => {
    for (const res of clients) res.write(`data: ${store.getState().revision}\n\n`);
  };

  async function handle(req, res) {
    const { pathname } = new URL(req.url, 'http://localhost');
    const { method } = req;

    if (method === 'GET' && Object.hasOwn(STATIC, pathname)) {
      const [name, type] = STATIC[pathname];
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
      res.end(fs.readFileSync(path.join(__dirname, 'public', name)));
      return;
    }

    if (method === 'GET' && pathname === '/api/state') return send(res, 200, store.getState());

    if (method === 'GET' && pathname === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      res.write(`retry: 2000\ndata: ${store.getState().revision}\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }

    const match = pathname.match(/^\/api\/(tasks|members)(?:\/([\w-]+))?$/);
    if (match) {
      const [, kind, id] = match;
      let status;
      let result;
      if (method === 'POST' && !id) {
        const body = await readJson(req);
        result = kind === 'tasks' ? store.addTask(body) : store.addMember(body);
        status = 201;
      } else if (method === 'PATCH' && id && kind === 'tasks') {
        result = store.updateTask(id, await readJson(req));
        status = 200;
      } else if (method === 'DELETE' && id) {
        if (kind === 'tasks') store.deleteTask(id);
        else store.deleteMember(id);
        status = 204;
      }
      if (status) {
        send(res, status, result);
        broadcast();
        return;
      }
    }

    throw new HttpError(404, 'Not found');
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((error) => {
      if (!error.status) console.error(error);
      send(res, error.status || 500, { error: error.status ? error.message : 'Server error' });
    });
  });

  // Keep idle event streams from being dropped by proxies.
  const heartbeat = setInterval(() => {
    for (const res of clients) res.write(': ping\n\n');
  }, 25_000);
  heartbeat.unref();
  server.on('close', () => clearInterval(heartbeat));

  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '127.0.0.1';
  const dataFile = process.env.DATA_FILE || path.join(__dirname, 'data', 'board.json');
  createServer(dataFile).listen(port, host, () => {
    console.log(`Team board running at http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
  });
}

module.exports = { createServer };
