# Uriel Architecture Overview

## 1. High-Level Request Flow

```mermaid
flowchart LR
    Client["Client"] --> Express["Express App (app.js)"]
    Express --> MW["Security & Parsing Middleware\n(helmet, cors, json, cookieParser)"]
    MW --> Routes["Routers (/api/v1/*)"]
    Routes --> Auth["IsAuthenticatedMiddleware\n(JWT + Redis blacklist)"]
    Auth --> Authz["authorizeRoles / ownership checks"]
    Authz --> Validate["SchemaValidationMiddleware\n(compiled AJV schemas)"]
    Validate --> Controllers["Controllers & Services"]
    Controllers --> DB["Shared Sequelize Instance\n(src/config/database.js + models/index.js)"]
    Controllers --> Redis["Redis (src/config/redis.js)"]
    Controllers --> External["SendGrid / Cloudinary"]
    Express --> Err["Central Error Handler\n(sanitized responses + redacted logs)"]
```

## 2. Single Database Instance & Registry

- `src/config/database.js` lazily creates and caches a single `Sequelize` instance via `getSequelize()`.
- `models/index.js` registers all Sequelize models and associations onto that shared instance.
- `src/config/db.js` authenticates the shared instance at startup without calling `sequelize.sync()`.
- `src/models/modelInit.js` returns `{ sequelize, models }` pointing to that same instance.
- Schema changes are managed via Sequelize CLI migrations (`migrations/`) configured by `.sequelizerc`.

## 3. Authentication & Token Lifecycle

1. **Register / Login**: Issues a short-lived HS256 access token (`type: "access"`, default `15m`) returned in JSON and a long-lived HS256 refresh token (`type: "refresh"`, default `7d`) stored in an `httpOnly` cookie.
2. **Storage**: Only the **SHA-256 hash** of the refresh token (and email confirmation / password reset tokens) is persisted in PostgreSQL.
3. **Refresh**: `POST /api/v1/auth/new-access-token` verifies signature, `type`, and hash equality using `crypto.timingSafeEqual`. It rotates the refresh token on every use. On mismatch, the stored refresh token is revoked to mitigate replay.
4. **Logout**: Clears the stored refresh token hash, clears the cookie, and writes the access token into Redis (`bl_<token>`) with TTL matching remaining lifetime (when Redis is connected).
5. **Password Reset**: Uses dedicated `resetPasswordCode` / `resetPasswordExpires` columns (1h expiry, single-use, SHA-256 hashed), returns generic responses to prevent account enumeration, and clears `refreshToken` to revoke active sessions.

## 4. Organisation Roles & Permission Matrix

Canonical role vocabulary (`src/shared/constants/roles.js`), matching `migrations/20250607080736-create-user-organisation.js`:

| Operation | `owner` | `admin` | `user` | Non-member |
|-----------|---------|---------|--------|------------|
| `GET /organisations/:orgId` | Allow | Allow | Allow | 403 |
| `GET /organisations/:orgId/allUsers` | Allow | Allow | 403 | 403 |
| `POST /organisations/:orgId/addUser` | Allow | Allow | 403 | 403 |
| `DELETE /organisations/:orgId/remove-user` (non-owner) | Allow | Allow | 403 | 403 |
| `PATCH /organisations/:orgId/assign-Admin` | Allow | 403 | 403 | 403 |
| `PATCH /organisations/:orgId/removeAdmin` | Allow | 403 | 403 | 403 |
| `POST /organisations/:orgId/leave` | 400 (must transfer) | Allow (self only) | Allow (self only) | 403 |

> **Future consideration:** Renaming the persisted `'user'` enum value to `'member'` requires a dedicated reversible data migration once production data is audited.

## 5. Logging & Error Handling Policy

- Pino (`src/config/logger.js`) redacts `authorization`, `cookie`, `set-cookie`, passwords, tokens, confirmation/reset codes, and `DATABASE_URL`.
- File request logger (`src/shared/middlewares/logEvents.js`) records `req.path` only (never query strings).
- Client error responses use a consistent `{ status: "error", message: "..." }` shape without raw stack traces, SQL details, or JWT library error objects.
