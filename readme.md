# Uriel | Multi-Tenant Workspace & Collaboration API

![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=flat&logo=node.js&logoColor=white)
![Express.js](https://img.shields.io/badge/Express.js-v4-black?style=flat&logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL%2016-4169E1?style=flat&logo=postgresql&logoColor=white)
![Sequelize](https://img.shields.io/badge/ORM-Sequelize-52B0E7?style=flat&logo=sequelize&logoColor=white)
![Redis](https://img.shields.io/badge/Cache%20%26%20Queues-Redis%207-DC382D?style=flat&logo=redis&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Realtime-Socket.IO-010101?style=flat&logo=socket.io&logoColor=white)

**Uriel** is a multi-tenant workspace backend designed for **small-to-medium distributed engineering and product teams** to manage organisation members, enforce project and task access control, coordinate work, and collaborate in real time from a single platform.

---

## The Problem & Solution

**The Problem:** Growing teams frequently coordinate people, projects, and tasks across disconnected tools — creating fragmented collaboration, inconsistent permissions, cross-team access mistakes, and weak visibility into who owns what.

**The Solution:** Uriel provides one secure, tenant-isolated backend platform where organisations own their members, enforce two-level role-based access control (organisation + project), manage projects and tasks atomically, and push updates to authorized real-time rooms.

---

## Key Capabilities

| Area | What You Get (User Benefit) | How It Works (Engineering Implementation) |
|------|-----------------------------|-------------------------------------------|
| **Identity & Multi-Device Sessions** | Sign in across multiple devices, inspect active sessions, revoke any single device, or sign out everywhere. | HS256 access tokens + rotating HTTP-only refresh cookies stored as SHA-256 hashes in `refresh_tokens`, reuse detection, Redis access-token blacklisting. |
| **User Profiles & Avatars** | Users securely view/update their own profile and upload validated avatars without exposing other users' data. | Self-ownership guard, allowlisted Joi updates, magic-byte MIME verification (`JPEG`/`PNG`/`WebP`, max 5 MB), Cloudinary upload with post-commit cleanup. |
| **Organisations & Ownership Transfer** | Create multi-tenant workspaces, manage admins/members, leave safely, and hand off ownership cleanly. | `owner`/`admin`/`user` RBAC, atomic `transfer-ownership` transaction, self-service `leave` ignoring `body.userId`. |
| **Projects & Hybrid RBAC** | Keep sensitive projects restricted to invited teammates while giving org owners/admins full oversight. | Two-level access model (ADR-002): org `owner`/`admin` see all org projects; org `user` needs active `ProjectMember` record. |
| **Tenant-Scoped Tasks** | Track tasks, filter by status, transition states, and assign teammates without risking cross-org leaks. | Every task route resolves `task → project → organisationId`, verifies hybrid project access, and restricts assignees to the same organisation. |
| **Faster Reads & Async Side Effects** | Snappy workspace reads and non-blocking email/audit processing. | Redis cache-aside (`CacheManager`) with event-driven invalidation, post-commit `EventBus`, BullMQ `email`/`audit` workers with graceful fallback. |
| **Real-Time Collaboration** | Live presence, typing indicators, room broadcasts, and tenant-scoped direct messages. | JWT-authenticated Socket.IO `/org`, `/project`, and `/dm` namespaces, Redis adapter, multi-connection socket-ID presence tracking, DM shared-org/length/rate limits. |
| **Security & Observability** | Consistent validation, brute-force protection, and traceable sanitized errors. | Helmet, CORS, Joi `validate()` on `params`/`query`/`body`, Redis-backed rate limiters, `X-Correlation-Id`, redacted Pino logs. |

---

## Core Workflows

### A. Organisation Onboarding & Governance
1. A user registers (`POST /api/v1/auth/register`) — Uriel atomically creates their account, default organisation, and `owner` membership.
2. The owner adds existing users (`POST /api/v1/organisations/:orgId/addUser`) and promotes trusted members to `admin` (`PATCH .../assign-Admin`).
3. When handing off leadership, the owner runs `POST /api/v1/organisations/:orgId/transfer-ownership`, allowing them to safely call `POST .../leave` afterwards.

### B. Project & Task Coordination
1. An organisation member creates a project (`POST /api/v1/projects/:organisationId`) and automatically becomes its project `owner`.
2. Project owners/leads (or org owners/admins) manage who can access the project (`.../members`).
3. Authorized members create tasks, update statuses (`todo` → `in_progress` → `done`), and assign teammates inside the same organisation.
4. Post-commit domain events invalidate Redis caches, enqueue BullMQ audit logs, and broadcast updates to `/org` and `/project` rooms.

### C. Real-Time Collaboration
1. An authenticated client connects to Socket.IO with its JWT access token.
2. On `/org` and `/project`, Uriel verifies active membership before joining rooms and tracks every active socket ID per user (marking offline only when the last tab/device disconnects).
3. On `/dm`, Uriel verifies both recipient existence and shared active organisation membership, enforces length and rate limits, and emits messages to the deterministic room.

---

## Implemented APIs vs Prepared DB Infrastructure

| Area | Status | Notes |
|------|--------|-------|
| Authentication & Multi-Device Sessions | **Implemented API** | `/api/v1/auth/*` incl. `/sessions` & `/logout-all` |
| User Profiles & Avatars | **Implemented API** | `/api/v1/users/*` |
| Organisations, Ownership Transfer & Memberships | **Implemented API** | `/api/v1/organisations/*` |
| Projects, Project Members & Hybrid RBAC | **Implemented API** | `/api/v1/projects/*` |
| Tasks & Tenant-Scoped Assignments | **Implemented API** | `/api/v1/tasks/*` |
| Socket.IO Presence, Typing & Transient DMs | **Implemented (WS)** | `/org`, `/project`, `/dm` (DMs not persisted yet) |
| Redis Caching, Rate Limiting & BullMQ Workers | **Implemented (Infra)** | Graceful fallback when Redis is unavailable |
| Notifications (`notifications` table) | **Prepared DB Only** | Planned in Phase 6A |
| Persistent Messaging (`messages` table) | **Prepared DB Only** | Planned in Phase 6B |
| Audit Log Query API (`audit_logs` table) | **Worker Writes / No Read API** | Query API planned in Phase 6A |

---

## Architecture Overview

Uriel is a **5-layer feature-modular monolith** composed synchronously via explicit DI in [`app.js`](app.js):

```text
src/
├── config/            # Single source of truth: env, Sequelize, Redis, Pino, CORS, Cloudinary
├── infrastructure/
│   ├── cache/         # CacheManager (Redis cache-aside + closed-Redis no-op)
│   ├── database/      # Sequelize models & CLI migrations (via .sequelizerc)
│   ├── email/         # EmailProvider, BannerLayout, EJS renderer, SendGrid/SMTP transports
│   ├── queue/         # BullMQ QueueManager (email & audit workers)
│   └── storage/       # CloudinaryProvider (buffered upload/destroy)
├── modules/
│   ├── auth/          # AuthService, AuthTokenService, RefreshTokenRepository, EmailConfirmation, PasswordReset
│   ├── users/         # Profiles, avatars, caching
│   ├── organisations/ # Multi-tenant org CRUD, ownership transfer, caching
│   ├── memberships/   # Org role management, member add/remove, self-leave
│   ├── projects/      # Projects, ProjectMember API, hybrid RBAC, tenant scoping, caching
│   └── tasks/         # Task CRUD, hybrid RBAC, status transitions, org-scoped assignments
├── shared/            # AppError, BaseRepository, EventBus, Joi validate(), rateLimiter, correlationId,
│                      # requestLogger, authorize, projectAccess, IsAuthenticatedMiddleware, utils
└── socket/            # Socket.IO server, JWT authMiddleware, multi-socket presence, /org /project /dm
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and [`docs/DECISIONS/`](docs/DECISIONS/) for detailed design diagrams, permission matrices, and ADRs.

---

## Getting Started

### Prerequisites

- **Node.js** `>= 20` (LTS recommended; CI runs Node 20)
- **npm**
- **PostgreSQL** `16` (or compatible)
- **Redis** `7` (optional in local dev; required in production for token blacklisting, caching, queues, rate limiting, and multi-instance Socket.IO)

### Local Setup

```bash
git clone https://github.com/AnaeleJoshua/Uriel.git
cd Uriel
npm ci
cp .env.example .env
# Edit .env with your database credentials and random JWT secrets
npm run migrate
npm run dev
```

### Docker Compose

```bash
cp .env.example .env
docker compose up --build
```

The API listens on `http://localhost:4000` by default.

### Key Environment Variables

See [`.env.example`](.env.example) for the complete list:

| Variable | Required | Description |
|----------|----------|-------------|
| `NODE_ENV` | No | `development` (default), `test`, or `production` |
| `PORT` | No | HTTP port (default `4000`) |
| `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DATABASE_NAME` | Dev/Test | PostgreSQL connection parameters |
| `DATABASE_URL` | Prod | PostgreSQL connection URI (required in production) |
| `REDIS_URL` | No | Redis connection URI (default `redis://localhost:6379`) |
| `ACCESS_TOKEN_SECRET`, `REFRESH_TOKEN_SECRET` | Yes | Secrets for HS256 access/refresh JWTs |
| `JWT_ACCESS_EXPIRATION`, `REFRESH_TOKEN_EXPIRATION` | No | Token TTLs (defaults `15m` / `7d`) |
| `EMAIL_PROVIDER` | No | `sendgrid` or `smtp` |
| `SENDGRID_API_KEY`, `EMAIL_FROM` | No | SendGrid email delivery |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | No | SMTP email delivery |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | No | Cloudinary avatar storage |
| `APP_BASE_URL` | No | Public base URL for email links |
| `CORS_ORIGINS` | No | Comma-separated allowed origins |

### Database Migrations

```bash
npm run migrate          # Apply pending migrations
npm run migrate:status   # Check applied/pending migrations
npm run migrate:undo     # Revert the most recent migration
```

---

## API Documentation (`/api/v1`)

Interactive Swagger UI is served at **`/api/v1/api-docs`** from canonical [`api.yaml`](api.yaml).

### System
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/health` | Public | Liveness health check |
| `GET` | `/api-docs` | Public | Swagger UI |

### Authentication (`/auth`)
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `POST` | `/auth/register` | Public | Register user + default organisation |
| `POST` | `/auth/login` | Public | Authenticate user & create device session |
| `POST` | `/auth/new-access-token` | Cookie | Rotate refresh token & issue new access token |
| `POST` | `/auth/logout` | Bearer | Revoke current session & blacklist access token |
| `GET` | `/auth/sessions` | Bearer | List active device sessions |
| `DELETE` | `/auth/sessions/:sessionId` | Bearer | Revoke one device session |
| `POST` | `/auth/logout-all` | Bearer | Revoke all active device sessions |
| `GET` | `/auth/confirm-email?token=...` | Public | Confirm email address |
| `POST` | `/auth/reset-password` | Public | Request password reset email |
| `POST` | `/auth/reset-password/confirm` | Public | Reset password & revoke sessions |

### Users (`/users`) — Self-Ownership Enforced
| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/users/:id` | Get own profile and organisations |
| `PATCH` | `/users/update/:id` | Update `firstName`, `lastName`, or `phone` |
| `POST` | `/users/:id/upload` | Upload avatar image (`JPEG`/`PNG`/`WebP`, max 5 MB) |
| `GET` | `/users/:id/avatar` | Get own avatar URL |

### Organisations & Memberships (`/organisations`)
| Method | Path | Role | Description |
|--------|------|------|-------------|
| `GET` | `/organisations` | Authenticated | List caller's organisations |
| `POST` | `/organisations` | Authenticated | Create organisation (caller becomes `owner`) |
| `GET` | `/organisations/:orgId` | Member | Get organisation details |
| `GET` | `/organisations/:orgId/allUsers` | `owner`/`admin` | List members |
| `POST` | `/organisations/:orgId/addUser` | `owner`/`admin` | Add existing user |
| `PATCH` | `/organisations/:orgId/assign-Admin` | `owner` | Promote member to `admin` |
| `PATCH` | `/organisations/:orgId/removeAdmin` | `owner` | Demote `admin` to `user` |
| `POST` | `/organisations/:orgId/transfer-ownership` | `owner` | Atomically transfer ownership |
| `DELETE` | `/organisations/:orgId/remove-user` | `owner`/`admin` | Remove non-owner member |
| `POST` | `/organisations/:orgId/leave` | Non-owner member | Leave organisation (caller only) |

### Projects & Project Members (`/projects`) — Hybrid RBAC
| Method | Path | Access | Description |
|--------|------|--------|-------------|
| `GET` | `/projects` | Authenticated | List active projects accessible to caller |
| `POST` | `/projects/:organisationId` | Org member | Create project (caller becomes project `owner`) |
| `GET` | `/projects/:organisationId/:projectId` | Hybrid project access | Get project details |
| `PUT` | `/projects/:organisationId/:projectId` | Hybrid project access | Update project |
| `PATCH` | `/projects/:organisationId/:projectId/archive` | Org `owner`/`admin` | Archive project |
| `PATCH` | `/projects/:organisationId/:projectId/unarchive` | Org `owner`/`admin` | Unarchive project |
| `DELETE` | `/projects/:organisationId/:projectId` | Org `owner`/`admin` | Delete project |
| `GET` | `/projects/:organisationId/:projectId/members` | Hybrid project access | List active project members |
| `POST` | `/projects/:organisationId/:projectId/members` | Org `owner`/`admin` or project `owner`/`lead` | Add org member to project |
| `PATCH` | `/projects/:organisationId/:projectId/members/:userId` | Org `owner`/`admin` or project `owner`/`lead` | Update project role (`member`/`lead`/`owner`) |
| `DELETE` | `/projects/:organisationId/:projectId/members/:userId` | Org `owner`/`admin` or project `owner`/`lead` | Soft-remove project member |

### Tasks (`/tasks`) — Hybrid Project Access Enforced
| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/tasks/project/:projectId` | Create a task in a project |
| `GET` | `/tasks/project/:projectId` | List project tasks (`?status=todo\|in_progress\|done`) |
| `GET` | `/tasks/:taskId` | Get task details |
| `PATCH` | `/tasks/:taskId` | Update task fields |
| `PATCH` | `/tasks/:taskId/status` | Transition task status |
| `DELETE` | `/tasks/:taskId` | Delete task |
| `GET` | `/tasks/:taskId/assignees` | List assigned users |
| `POST` | `/tasks/:taskId/assign` | Assign same-organisation user to task |
| `DELETE` | `/tasks/:taskId/assign` | Unassign user from task |

---

## Testing

```bash
npm test
```

Tests use Node's built-in test runner (`node --test`) covering unit tests for services and repositories, infrastructure/DI tests, Socket.IO/presence/queue tests, and HTTP integration tests against `createApp()` with no external database required.

---

## Roadmap

See [`Uriel_system_architecture/part13_post_refactor_roadmap.md`](Uriel_system_architecture/part13_post_refactor_roadmap.md) and [`refactor.md`](refactor.md) for upcoming phases:
- **Phase 6A**: Shared cursor pagination, persistent Notifications module, append-only Audit Log query API, BullMQ DLQ.
- **Phase 6B**: Persistent Messaging (`conversations`, `conversation_participants`, `messages`) + `docs/ASYNCAPI.md`.
- **Phase 7A**: Task comments, attachments, priorities/labels/subtasks, scheduled due-date reminders, search.
- **Phase 7B**: Email invitations, OAuth2/OIDC (Google/GitHub), full OpenAPI response schemas/`operationId`s, `/api/v2` resource-oriented routes.
- **Phase 8**: Live Postgres/Redis CI E2E tests, graceful shutdown, `.dockerignore` optimization, Prometheus/OpenTelemetry metrics, load benchmarks, backup/restore drill.
