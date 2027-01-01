# Uriel | Modular Workspace & Task Management API

![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=flat&logo=node.js&logoColor=white)
![Express.js](https://img.shields.io/badge/Express.js-v4-black?style=flat&logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL-4169E1?style=flat&logo=postgresql&logoColor=white)
![Sequelize](https://img.shields.io/badge/ORM-Sequelize-52B0E7?style=flat&logo=sequelize&logoColor=white)
![Redis](https://img.shields.io/badge/Cache%20%26%20Queues-Redis-DC382D?style=flat&logo=redis&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Realtime-Socket.IO-010101?style=flat&logo=socket.io&logoColor=white)

**Uriel** is an event-driven, feature-modular Node.js/Express monolith for authentication, user profiles, organisations, memberships, projects, and tasks — backed by PostgreSQL (Sequelize migrations & CUID2 keys), Redis (token blacklisting, cache-aside caching, rate limiting, Socket.IO adapter, presence), BullMQ background queues, Socket.IO namespaces, pluggable email delivery (SendGrid / SMTP + EJS), and Cloudinary avatar uploads.

---

## Architecture Overview

The codebase follows a strict 5-layer feature-modular monolith wired via explicit synchronous Dependency Injection from [`app.js`](app.js):

```text
src/
├── config/            # Single source of truth for env, Sequelize, Redis, Pino, CORS, Cloudinary
├── infrastructure/
│   ├── cache/         # CacheManager (Redis cache-aside + safe no-op when disconnected)
│   ├── database/      # Sequelize models & CLI migrations (configured via .sequelizerc)
│   ├── email/         # Provider-agnostic EmailProvider, BannerLayout, EJS renderer, SendGrid/SMTP transports
│   ├── queue/         # BullMQ QueueManager (email & audit log workers)
│   └── storage/       # CloudinaryProvider (buffered image upload/destroy)
├── modules/
│   ├── auth/          # AuthService, TokenService, EmailConfirmationService, PasswordResetService
│   ├── users/         # Self-service profiles, avatar upload/retrieval, caching
│   ├── organisations/ # Multi-tenant organisation CRUD, owner assignment, caching
│   ├── memberships/   # Role management (owner/admin/user), member add/remove, self-leave
│   ├── projects/      # Org-scoped projects, RBAC, archive/unarchive, cross-tenant checks, caching
│   └── tasks/         # Task CRUD, status transitions (todo/in_progress/done), user assignments
├── shared/            # AppError hierarchy, BaseRepository, EventBus, Joi validate(), rateLimiter,
│                      # correlationId, requestLogger, authorize, IsAuthenticatedMiddleware, utils
└── socket/            # Socket.IO server, JWT authMiddleware, Redis presence, /org /project /dm namespaces
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for deeper architectural notes and role matrices.

---

## Implemented Features

- **Authentication (`/api/v1/auth`)**: registration (with default organisation creation), login, HS256 JWT access tokens, rotating HTTP-only refresh cookies with SHA-256 hashing & reuse revocation, logout with Redis access-token blacklisting, email confirmation, and non-enumerating password reset.
- **User Profiles (`/api/v1/users`)**: self-ownership enforced on every endpoint, allowlisted profile updates, magic-byte-verified image uploads (JPEG/PNG/WebP, max 5 MB) streamed to Cloudinary, and post-commit cleanup of replaced avatars.
- **Organisations & Memberships (`/api/v1/organisations`)**: create/list/read organisations, member-only detail reads, owner/admin RBAC (`owner`, `admin`, `user`), member add/remove, promote/demote admin, and self-service leave (ignoring `body.userId` and blocking owner leave without transfer).
- **Projects (`/api/v1/projects`)**: org-scoped creation (caller becomes project owner), tenant-scoped `GET /projects` listing only active projects in the caller's organisations, org-member RBAC on read/update, owner/admin RBAC on archive/unarchive/delete, and cross-tenant `organisationId` isolation.
- **Tasks (`/api/v1/tasks`)**: task CRUD, status filtering (`?status=todo|in_progress|done`), status transitions with domain events (`created`, `updated`, `status_changed`, `completed`, `assigned`, `unassigned`, `deleted`), and duplicate-safe user assignments.
- **Event-Driven Side Effects, Caching & Queues**: singleton `EventBus` emitting strictly post-commit, Redis cache-aside reads with event-driven invalidation, and BullMQ background workers for async email delivery and audit-log persistence (with graceful direct fallback when Redis is unavailable).
- **Real-Time Collaboration (Socket.IO)**: JWT-authenticated `/org`, `/project`, and `/dm` namespaces with Redis adapter support, presence tracking, typing indicators, and domain-event-to-room broadcasts.
- **Security & Observability**: Helmet headers, CORS controls, Joi validation (`params`, `query`, `body` with unknown-field stripping), Redis-backed rate limiting (`apiLimiter`, `authLimiter`, `strictLimiter` with in-memory fallback), `X-Correlation-Id` propagation, redacted Pino structured logging, and sanitized error responses.
- **API Documentation & Health**: interactive Swagger UI at `/api/v1/api-docs` generated from [`api.yaml`](api.yaml) (30 documented paths) and `GET /api/v1/health`.

---

## Prerequisites

- **Node.js** `>= 18` (tested on `v24`, CI runs `20`)
- **npm**
- **PostgreSQL** `16` (or compatible)
- **Redis** `7` (optional in local dev; required in production for token blacklisting, caching, queues, rate limiting, and multi-instance Socket.IO)

---

## Quick Start

### Local Setup

```bash
git clone https://github.com/AnaeleJoshua/Uriel.git
cd Uriel
npm ci
cp .env.example .env
# Edit .env with your local database credentials and random JWT secrets
npm run migrate
npm run dev
```

### Docker Compose

```bash
cp .env.example .env
docker compose up --build
```

The API listens on `http://localhost:4000` by default.

---

## Environment Variables

See [`.env.example`](.env.example) for the complete list. Key variables:

| Variable | Required | Description |
|----------|----------|-------------|
| `NODE_ENV` | No | `development` (default), `test`, or `production` |
| `PORT` | No | HTTP port (default `4000`) |
| `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DATABASE_NAME` | Dev/Test | PostgreSQL connection parameters |
| `DATABASE_URL` | Prod | PostgreSQL connection URI (required when `NODE_ENV=production`) |
| `REDIS_URL` | No | Redis connection URI (default `redis://localhost:6379`) |
| `ACCESS_TOKEN_SECRET` | Yes | Secret for HS256 access tokens |
| `JWT_ACCESS_EXPIRATION` | No | Access token TTL (default `15m`) |
| `REFRESH_TOKEN_SECRET` | Yes | Secret for HS256 refresh tokens |
| `REFRESH_TOKEN_EXPIRATION` | No | Refresh token TTL (default `7d`) |
| `EMAIL_PROVIDER` | No | `sendgrid` or `smtp` |
| `SENDGRID_API_KEY`, `EMAIL_FROM` | No | SendGrid email delivery |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | No | SMTP email delivery (when `EMAIL_PROVIDER=smtp`) |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | No | Cloudinary avatar storage |
| `APP_BASE_URL` | No | Public base URL used in email links |
| `CORS_ORIGINS` | No | Comma-separated allowed origins |

---

## Database Migrations

Schema changes are managed exclusively through Sequelize CLI migrations pointing to `src/infrastructure/database/{models,migrations}` (no automatic `sequelize.sync()` at startup).

```bash
npm run migrate          # Apply pending migrations
npm run migrate:status   # Show applied/pending migrations
npm run migrate:undo     # Revert the most recent migration
```

Includes core tables plus Phase 3 migrations for `refresh_tokens`, `audit_logs`, `notifications`, `messages`, and lookup/partial indexes.

---

## API Endpoints (`/api/v1`)

### System

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/api/v1/health` | Public | Server health status |
| `GET` | `/api/v1/api-docs` | Public | Swagger UI documentation |

### Authentication (`/api/v1/auth`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `POST` | `/auth/register` | Public | Register user + create default organisation |
| `POST` | `/auth/login` | Public | Authenticate user and issue tokens |
| `POST` | `/auth/new-access-token` | Cookie | Rotate refresh cookie and issue new access token |
| `POST` | `/auth/logout` | Bearer | Revoke refresh token and blacklist access token |
| `GET` | `/auth/confirm-email?token=...` | Public | Confirm email address |
| `POST` | `/auth/reset-password` | Public | Request password reset email |
| `POST` | `/auth/reset-password/confirm` | Public | Reset password with one-time token |

### Users (`/api/v1/users`)

All endpoints require a valid Bearer token and enforce self-ownership (`req.user.userId === :id`).

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/users/:id` | Get own profile and organisations |
| `PATCH` | `/users/update/:id` | Update `firstName`, `lastName`, or `phone` |
| `POST` | `/users/:id/upload` | Upload avatar image (JPEG/PNG/WebP, max 5 MB) |
| `GET` | `/users/:id/avatar` | Get own avatar URL |

### Organisations & Memberships (`/api/v1/organisations`)

All endpoints require a valid Bearer token.

| Method | Path | Role Requirement | Description |
|--------|------|------------------|-------------|
| `GET` | `/organisations` | Authenticated | List caller's organisations |
| `POST` | `/organisations` | Authenticated | Create organisation (caller becomes `owner`) |
| `GET` | `/organisations/:orgId` | Member (`owner`/`admin`/`user`) | Get organisation details |
| `GET` | `/organisations/:orgId/allUsers` | `owner` or `admin` | List members |
| `POST` | `/organisations/:orgId/addUser` | `owner` or `admin` | Add existing user |
| `PATCH` | `/organisations/:orgId/assign-Admin` | `owner` | Promote member to `admin` |
| `PATCH` | `/organisations/:orgId/removeAdmin` | `owner` | Demote `admin` to `user` |
| `DELETE` | `/organisations/:orgId/remove-user` | `owner` or `admin` | Remove non-owner member |
| `POST` | `/organisations/:orgId/leave` | Member (non-owner) | Leave organisation (caller only) |

### Projects (`/api/v1/projects`)

All endpoints require a valid Bearer token. Org-scoped routes verify membership and ensure `:projectId` belongs to `:organisationId`.

| Method | Path | Role Requirement | Description |
|--------|------|------------------|-------------|
| `GET` | `/projects` | Authenticated | List active projects in caller's organisations |
| `POST` | `/projects/:organisationId` | Member | Create project (caller becomes project owner) |
| `GET` | `/projects/:organisationId/:projectId` | Member | Get project details |
| `PUT` | `/projects/:organisationId/:projectId` | Member | Update project details |
| `PATCH` | `/projects/:organisationId/:projectId/archive` | `owner` or `admin` | Archive project |
| `PATCH` | `/projects/:organisationId/:projectId/unarchive` | `owner` or `admin` | Unarchive project |
| `DELETE` | `/projects/:organisationId/:projectId` | `owner` or `admin` | Delete project |

### Tasks (`/api/v1/tasks`)

All endpoints require a valid Bearer token.

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/tasks/project/:projectId` | Create a task in a project |
| `GET` | `/tasks/project/:projectId` | List project tasks (optional `?status=todo\|in_progress\|done`) |
| `GET` | `/tasks/:taskId` | Get task details |
| `PATCH` | `/tasks/:taskId` | Update task fields |
| `PATCH` | `/tasks/:taskId/status` | Transition task status |
| `DELETE` | `/tasks/:taskId` | Delete task |
| `GET` | `/tasks/:taskId/assignees` | List assigned users |
| `POST` | `/tasks/:taskId/assign` | Assign user to task |
| `DELETE` | `/tasks/:taskId/assign` | Unassign user from task |

---

## Testing

```bash
npm test
```

Tests use Node's built-in test runner (`node --test`) covering unit tests for all module services and repositories, infrastructure/DI tests (cache, email, storage, queues, Socket.IO, security middleware), and full HTTP integration tests against `createApp()` — with no external database required.
