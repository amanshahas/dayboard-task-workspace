import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { openDatabase, taskView } from './database.js';
import { hashPassword, verifyPassword, issueToken, verifyToken } from './security.js';

const secret = process.env.JWT_SECRET;
if (!secret || secret.length < 32 || secret.startsWith('replace-with-')) {
  console.error('Set JWT_SECRET to a random value of at least 32 characters.');
  process.exit(1);
}
const db = openDatabase();
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/login', ['index.html', 'text/html; charset=utf-8']],
  ['/dashboard', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/mark.svg', ['mark.svg', 'image/svg+xml']]
]);
const frontend = new URL('../frontend/', import.meta.url);
const limits = new Map();
const cleanup = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of limits) if (entry.until <= now) limits.delete(key);
}, 60_000);
cleanup.unref();

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(value === undefined ? undefined : JSON.stringify(value));
}
async function body(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'Send JSON data.');
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16_384) throw new HttpError(413, 'Request is too large.');
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString());
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch { throw new HttpError(400, 'Invalid JSON object.'); }
}
function rateLimit(req) {
  const key = req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  let entry = limits.get(key);
  if (!entry || entry.until <= now) {
    if (limits.size >= 10_000) throw new HttpError(429, 'Too many attempts. Try again later.');
    entry = { count: 0, until: now + 60_000 };
    limits.set(key, entry);
  }
  if (++entry.count > 20) throw new HttpError(429, 'Too many attempts. Try again in a minute.');
}
function credentials(input) {
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const password = input.password;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address.');
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) throw new HttpError(400, 'Password must contain 12 to 128 characters.');
  return { email, password };
}
function validateTask(input, partial = false) {
  const allowed = ['title', 'description', 'dueDate', 'isCompleted'];
  if (Object.keys(input).some(k => !allowed.includes(k))) throw new HttpError(400, 'Unknown task field.');
  const result = {};
  if (!partial || 'title' in input) {
    if (typeof input.title !== 'string' || !input.title.trim() || input.title.trim().length > 120) throw new HttpError(400, 'Title must contain 1 to 120 characters.');
    result.title = input.title.trim();
  }
  if (!partial || 'description' in input) {
    if (typeof input.description !== 'string' || input.description.length > 1000) throw new HttpError(400, 'Description must be text of at most 1,000 characters.');
    result.description = input.description.trim();
  }
  if (!partial || 'dueDate' in input) {
    const d = input.dueDate;
    if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d) || !Number.isFinite(Date.parse(d)) || new Date(d).toISOString().slice(0, 10) !== d) throw new HttpError(400, 'Enter a valid due date.');
    result.dueDate = d;
  }
  if ('isCompleted' in input) {
    if (typeof input.isCompleted !== 'boolean') throw new HttpError(400, 'Completion must be true or false.');
    result.isCompleted = input.isCompleted;
  } else if (!partial) result.isCompleted = false;
  if (partial && !Object.keys(result).length) throw new HttpError(400, 'Provide at least one task field.');
  return result;
}
function currentUser(req) {
  const match = /^Bearer ([A-Za-z0-9_.-]+)$/.exec(req.headers.authorization || '');
  const id = match && verifyToken(match[1], secret);
  const user = id && db.prepare('SELECT id, email FROM users WHERE id = ?').get(id);
  if (!user) throw new HttpError(401, 'Your session has expired. Please sign in again.');
  return user;
}
const findTask = (id, userId) => db.prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?').get(id, userId);

async function route(req, res) {
  const path = new URL(req.url, 'http://localhost').pathname;
  const method = req.method;
  if (method === 'GET' && assets.has(path)) {
    const [file, type] = assets.get(path);
    const content = await readFile(fileURLToPath(new URL(file, frontend)));
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    return res.end(content);
  }
  if (method === 'GET' && path === '/health') return json(res, 200, { status: 'ok' });
  if (method === 'POST' && ['/api/auth/signup', '/api/auth/login'].includes(path)) {
    rateLimit(req);
    const { email, password } = credentials(await body(req));
    let user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (path.endsWith('signup')) {
      if (user) throw new HttpError(409, 'An account with that email already exists.');
      const passwordHash = await hashPassword(password);
      const id = randomUUID();
      try {
        db.prepare('INSERT INTO users (id,email,password_hash,created_at) VALUES (?,?,?,?)').run(id, email, passwordHash, new Date().toISOString());
      } catch (err) {
        if (String(err.message).includes('UNIQUE')) throw new HttpError(409, 'An account with that email already exists.');
        throw err;
      }
      user = { id, email };
    } else {
      // A dummy hash keeps the password derivation cost similar for unknown accounts.
      const hash = user?.password_hash || '00000000000000000000000000000000:' + '00'.repeat(64);
      const valid = await verifyPassword(password, hash);
      if (!user || !valid) throw new HttpError(401, 'Email or password is incorrect.');
    }
    return json(res, path.endsWith('signup') ? 201 : 200, {
      token: issueToken(user.id, secret), user: { id: user.id, email: user.email }
    });
  }
  if (path === '/api/me' && method === 'GET') return json(res, 200, { user: currentUser(req) });
  if (path === '/api/tasks' || /^\/api\/tasks\/[^/]+$/.test(path)) {
    const user = currentUser(req);
    if (path === '/api/tasks' && method === 'GET') {
      const rows = db.prepare('SELECT * FROM tasks WHERE user_id = ? ORDER BY due_date, created_at').all(user.id);
      return json(res, 200, { tasks: rows.map(taskView) });
    }
    if (path === '/api/tasks' && method === 'POST') {
      const t = validateTask(await body(req));
      const id = randomUUID(), now = new Date().toISOString();
      db.prepare('INSERT INTO tasks (id,user_id,title,description,due_date,is_completed,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)')
        .run(id, user.id, t.title, t.description, t.dueDate, Number(t.isCompleted), now, now);
      return json(res, 201, { task: taskView(findTask(id, user.id)) });
    }
    const id = path.split('/')[3];
    if (id && ['PATCH', 'PUT', 'DELETE'].includes(method)) {
      const changes = method === 'DELETE' ? null : validateTask(await body(req), method === 'PATCH');
      const row = findTask(id, user.id);
      if (!row) throw new HttpError(404, 'Task not found.');
      if (method === 'DELETE') {
        db.prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?').run(id, user.id);
        return json(res, 204);
      }
      const t = { ...taskView(row), ...changes };
      db.prepare('UPDATE tasks SET title=?, description=?, due_date=?, is_completed=?, updated_at=? WHERE id=? AND user_id=?')
        .run(t.title, t.description, t.dueDate, Number(t.isCompleted), new Date().toISOString(), id, user.id);
      return json(res, 200, { task: taskView(findTask(id, user.id)) });
    }
    throw new HttpError(405, 'Method not allowed.');
  }
  throw new HttpError(404, 'Endpoint not found.');
}
const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  try { await route(req, res); }
  catch (err) {
    if (res.headersSent || res.destroyed) return;
    if (!(err instanceof HttpError)) console.error('Request failed:', err.message);
    json(res, err.status || 500, { error: err instanceof HttpError ? err.message : 'Something went wrong. Please try again.' });
  }
});
server.requestTimeout = 15_000;
server.headersTimeout = 10_000;
server.listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1', () => {
  console.log('Dayboard listening on', server.address());
});
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => {
  server.close(() => { db.close(); process.exit(0); });
});
