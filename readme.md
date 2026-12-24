# Uriel | User & Organisation Management API

![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=flat&logo=node.js&logoColor=white)
![Express.js](https://img.shields.io/badge/Express.js-v4-black?style=flat&logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL-4169E1?style=flat&logo=postgresql&logoColor=white)
![Sequelize](https://img.shields.io/badge/ORM-Sequelize-52B0E7?style=flat&logo=sequelize&logoColor=white)
![JWT](https://img.shields.io/badge/Auth-JWT-yellow?style=flat&logo=jsonwebtokens&logoColor=black)

**Uriel** is a Node.js/Express REST API for authentication, user profiles, and multi-user organisation management backed by PostgreSQL, Sequelize migrations, Redis token blacklisting, SendGrid email delivery, and Cloudinary avatar uploads.

> **Status note:** User/organisation management and authentication flows are implemented. Project and task management modules are under active refactor and not yet production-ready.

---

## Implemented Features

- **Authentication**: registration, login, JWT access tokens, rotating HTTP-only refresh token cookies, logout with Redis access-token blacklisting, email confirmation, and password reset.
- **User Profiles**: self-service profile read/update (ownership enforced, allowlisted fields only) and avatar upload/retrieval.
- **Organisation Management**: create/list organisations, member-gated detail reads, admin/owner role management, member add/remove, and self-service leave.
- **Validation & Security**: compiled AJV JSON schemas returning HTTP `400`, Helmet headers, CORS origin controls, redacted Pino logging, and sanitized error responses.
- **API Documentation**: Swagger UI served at `/api/v1/api-docs` from `api.yaml`.
- **Health Check**: `GET /api/v1/health`.

## Planned / In-Progress

- Full project, project-member, and task management endpoints (`src/feature/project/`).
- Dedicated admin user-management endpoints.
- Socket.IO real-time updates (`src/socket/`).

---

## Prerequisites

- **Node.js** `>= 18` (tested on `v24`, CI runs `20`)
- **npm**
- **PostgreSQL** `16` (or compatible)
- **Redis** `7` (optional for local development; required for access-token blacklisting)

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
| `SENDGRID_API_KEY`, `EMAIL_FROM` | No | SendGrid email delivery |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | No | Cloudinary avatar storage |
| `CORS_ORIGINS` | No | Comma-separated allowed origins |

---

## Database Migrations

Production schema changes are managed exclusively through Sequelize migrations (no automatic `sequelize.sync()` at startup).

```bash
npm run migrate          # Apply pending migrations
npm run migrate:status   # Show applied/pending migrations
npm run migrate:undo     # Revert the most recent migration
```

---

## API Endpoints (`/api/v1`)

### Health & Docs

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
| `POST` | `/users/:id/upload` | Upload avatar image (JPEG/PNG/WebP, max 5MB) |
| `GET` | `/users/:id/avatar` | Get own avatar URL |

### Organisations (`/api/v1/organisations`)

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

---

## Testing

```bash
npm test
```

Tests use Node's built-in test runner (`node --test`) and require no external database or production credentials.

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for architecture details and role permission matrices.
