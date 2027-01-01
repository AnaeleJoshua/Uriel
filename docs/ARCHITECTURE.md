# Uriel Architecture Overview

## 1. High-Level Request & Event Flow

```mermaid
flowchart LR
    Client["Client"] --> Express["Express App (app.js)"]
    Express --> MW["Security & Observability\n(helmet, correlationId, requestLogger, cors, rateLimiter)"]
    MW --> Routes["Module Routers (/api/v1/*)"]
    Routes --> Auth["IsAuthenticatedMiddleware\n(JWT + Redis blacklist)"]
    Auth --> Authz["RBAC Middleware & Service Guards\n(org roles + hybrid project access)"]
    Authz --> Validate["Joi validate() Middleware\n(params / query / body)"]
    Validate --> Controllers["Controllers (asyncHandler)"]
    Controllers --> Services["Services (withTransaction)"]
    Services --> Repos["Repositories (BaseRepository)"]
    Repos --> DB["Shared Sequelize Singleton\n(src/config/database.js)"]
    Services --> Cache["CacheManager (Redis)"]
    Services -. "post-commit emit" .-> Bus["EventBus"]
    Bus --> Listeners["Module Listeners"]
    Listeners --> Cache
    Listeners --> Queue["QueueManager (BullMQ)"]
    Listeners --> Socket["Socket.IO (/org, /project, /dm)"]
    Queue --> Ext["EmailProvider / AuditLog"]
    Express --> Err["Central Error Handler\n(sanitized JSON + correlationId)"]
```

## 2. Five-Layer Feature-Modular Monolith

- **Composition Root (`app.js`)**: Lazily wires all repositories, services, controllers, routers, middleware, Socket.IO namespaces, and BullMQ workers via explicit synchronous dependency injection (`createApp()` + `startServer()`).
- **Presentation (`*.routes.js`, `*.controller.js`, `src/socket/`)**: HTTP parsing, Joi validation, auth/RBAC middleware, `asyncHandler`, and Socket.IO namespaces. Zero direct DB queries or business logic.
- **Application (`*.service.js`, `*.validation.js`)**: Business orchestration, `withTransaction()` boundaries, cache-aside reads (no transactions on reads), and post-commit domain events.
- **Domain (`src/shared/events/EventBus.js`, `*.events.js`, `*.listeners.js`)**: Decoupled post-commit domain events triggering cache invalidation, email delivery, audit logging, and real-time room broadcasts.
- **Infrastructure (`*.repository.js`, `src/infrastructure/`)**: `BaseRepository` subclasses, `src/infrastructure/database/{models,migrations}/` (configured via `.sequelizerc`), `CacheManager`, `QueueManager`, `EmailProvider` (SendGrid/SMTP + EJS), and `CloudinaryProvider`.

## 3. Single Database Instance & Migrations

- `src/config/database.js` creates and caches a single `Sequelize` singleton via `getSequelize()`.
- `src/infrastructure/database/models/index.js` registers all models and associations onto that shared singleton.
- Schema changes are managed exclusively via Sequelize CLI migrations in `src/infrastructure/database/migrations/` (no `sequelize.sync()` at startup).

## 4. Authentication & Multi-Device Session Lifecycle

1. **Register / Login**: Issues a short-lived HS256 access token (`type: "access"`, default `15m`) in JSON and a long-lived HS256 refresh token (`type: "refresh"`, default `7d`) in an `httpOnly` cookie (`refresh-token`).
2. **Per-Device Session Storage**: SHA-256 hashes of refresh tokens are persisted in `refresh_tokens` (`tokenId`, `userId`, `token`, `deviceInfo`, `expiresAt`, `revokedAt`). Users can list active sessions (`GET /api/v1/auth/sessions`), revoke a single session (`DELETE /api/v1/auth/sessions/:sessionId`), or revoke all devices (`POST /api/v1/auth/logout-all`).
3. **Rotation & Reuse Detection**: `POST /api/v1/auth/new-access-token` verifies signature, `type`, expiry, active status, and constant-time hash match (`crypto.timingSafeEqual`). Reusing a revoked/mismatched token revokes the matching session(s) immediately.
4. **Logout**: Revokes the current session record, clears the cookie, and blacklists the access token in Redis (`bl_<token>`) for its remaining TTL (fails closed with `503` in production if Redis is down).
5. **Password Reset**: Uses SHA-256 hashed, single-use `resetPasswordCode` / `resetPasswordExpires` (1h TTL), returns generic non-enumerating responses, and revokes active refresh sessions on success.

## 5. Security & Tenant Isolation Model (ADR-002)

### Organisation Roles (`src/shared/constants/roles.js`)

| Operation | `owner` | `admin` | `user` | Non-member |
|-----------|---------|---------|--------|------------|
| `GET /organisations/:orgId` | Allow | Allow | Allow | 403 |
| `GET /organisations/:orgId/allUsers` | Allow | Allow | 403 | 403 |
| `POST /organisations/:orgId/addUser` | Allow | Allow | 403 | 403 |
| `DELETE /organisations/:orgId/remove-user` (non-owner) | Allow | Allow | 403 | 403 |
| `PATCH /organisations/:orgId/assign-Admin` | Allow | 403 | 403 | 403 |
| `PATCH /organisations/:orgId/removeAdmin` | Allow | 403 | 403 | 403 |
| `POST /organisations/:orgId/transfer-ownership` | Allow | 403 | 403 | 403 |
| `POST /organisations/:orgId/leave` | 400 (must transfer) | Allow (self) | Allow (self) | 403 |

### Hybrid Project & Task Access

| Operation | Org `owner` / `admin` | Org `user` + Active `ProjectMember` | Org `user` (not in project) | Outsider |
|-----------|----------------------|--------------------------------------|-----------------------------|----------|
| `POST /projects/:orgId` | Allow | Allow | Allow | 403 |
| `GET/PUT /projects/:orgId/:projectId` | Allow | Allow | 403 | 403 |
| `PATCH archive/unarchive` & `DELETE /projects/:orgId/:projectId` | Allow | 403 | 403 | 403 |
| `GET/POST/PATCH/DELETE /projects/:orgId/:projectId/members*` | Allow | Read: Allow; Manage: `owner`/`lead` only | 403 | 403 |
| All `/tasks/*` operations (incl. assign/unassign) | Allow | Allow | 403 | 403 |
| Socket.IO `/dm` `join:dm` & `message:send` | Shared org required | Shared org required | Shared org required | Rejected |

## 6. Logging, Rate Limiting & Error Handling

- **Pino (`src/config/logger.js`)** redacts `authorization`, `cookie`, `set-cookie`, passwords, tokens, confirmation/reset codes, and `DATABASE_URL`.
- **Correlation IDs**: Every request receives/propagates `X-Correlation-Id` and a scoped `req.log`.
- **Rate Limiting (`src/shared/middleware/rateLimiter.js`)**: Redis-backed `apiLimiter`, `authLimiter`, and `strictLimiter` with automatic in-memory fallback when Redis is unavailable or in test mode.
- **Error Handler**: Operational `AppError` subclasses and Joi validation errors map cleanly to sanitized JSON responses without leaking stack traces or internal DB/JWT error objects in production.

## 7. Architecture Decision Records

- [ADR-001: Target Persona & Product Positioning](./DECISIONS/ADR-001-target-persona.md)
- [ADR-002: Hybrid Organisation & Project RBAC Model](./DECISIONS/ADR-002-hybrid-project-rbac.md)
