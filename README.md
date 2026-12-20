# Dayboard

A responsive task workspace with a same-origin REST API, JWT authentication and SQLite persistence. Built with Node.js core modules; no package installation is required.

## Quick start

Requirements: Node.js 24 or newer and npm.

```sh
cp .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Put the generated value in `JWT_SECRET` in `.env`. Keep this file private. Then:

```sh
npm run init
npm start
```

Open http://127.0.0.1:3000. Create an account to begin. The server also initializes the schema on startup. The initialization command prints:

```text
Database initialized. Tables: tasks, users
```

The database is created at `data/dayboard.sqlite` by default. SQLite uses WAL mode and foreign keys. The file and local secrets are excluded from Git.

## Configuration

| Variable | Purpose |
| --- | --- |
| `JWT_SECRET` | Required random signing key, at least 32 characters. Never commit it. |
| `PORT` | HTTP port; defaults to 3000. |
| `HOST` | Bind address; defaults to 127.0.0.1. |
| `DATABASE_PATH` | SQLite file path; defaults to ./data/dayboard.sqlite. |
| `NODE_ENV` | Deployment label; set to production in production environments. |

Environment variables override values in `.env`. Use a secret manager for deployments. Rotating the signing key invalidates existing tokens. The browser stores the access token in memory and sends it as a Bearer header. Tokens expire after one hour. Reloading the page or signing out clears the local session; sign in again to continue.

## API

All task endpoints require `Authorization: Bearer <token>`. JSON requests use `Content-Type: application/json`.

| Method | Endpoint | Result |
| --- | --- | --- |
| POST | /api/auth/signup | Create account; returns token and user (201) |
| POST | /api/auth/login | Sign in; returns token and user (200) |
| GET | /api/me | Current user |
| GET | /api/tasks | List current user's tasks |
| POST | /api/tasks | Create task (201) |
| PUT | /api/tasks/:id | Replace task fields |
| PATCH | /api/tasks/:id | Update selected fields |
| DELETE | /api/tasks/:id | Delete task (204) |
| GET | /health | Process health |

Task JSON example:

```json
{
  "title": "Review project brief",
  "description": "Confirm the release scope.",
  "dueDate": "2027-01-15",
  "isCompleted": false
}
```

Title is required and limited to 120 characters; description is required text up to 1,000 characters and may be empty. Due dates must be valid YYYY-MM-DD dates. Completion must be a boolean. POST defaults completion to false. PUT requires title, description and due date; omitted completion defaults to false. PATCH accepts one or more fields. Invalid input returns 400; authentication failures return 401; missing or inaccessible tasks return 404. Authentication attempts are rate limited per connection address.

## Project structure

- `frontend/`: responsive HTML, CSS and browser state management
- `backend/`: HTTP routing, security, database schema and initialization
- `docs/screenshots/`: captures of the running application and source
- `docs/project-report.pdf`: project report

## Deployment

Terminate HTTPS at a trusted reverse proxy and bind the Node process to a private interface. Configure persistent storage for the SQLite file and restrict its filesystem permissions. Back up using SQLite's online backup mechanism or a consistent snapshot that includes the WAL. The built-in rate limiter is process-local and sees the proxy address; configure distributed rate limiting at the edge before multi-instance deployment. This SQLite implementation is intended for a single service instance. Add centralized monitoring, operational backups and a reviewed secret rotation policy for a production deployment. Logout clears the browser token; previously issued tokens remain valid until expiration.
