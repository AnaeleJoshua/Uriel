/**
 * Canonical RBAC role definitions used across models, middleware, and controllers.
 *
 * Organisation roles match the existing PostgreSQL enum in
 * migrations/20250607080736-create-user-organisation.js: ('owner', 'admin', 'user').
 */
const ORG_ROLES = Object.freeze({
  OWNER: "owner",
  ADMIN: "admin",
  USER: "user",
});

const PROJECT_ROLES = Object.freeze({
  OWNER: "owner",
  LEAD: "lead",
  MEMBER: "member",
});

module.exports = Object.freeze({
  // Organisation-level roles (canonical)
  ORG_OWNER: ORG_ROLES.OWNER,
  ORG_ADMIN: ORG_ROLES.ADMIN,
  ORG_USER: ORG_ROLES.USER,
  ORG_ROLES,

  // Project-level roles (canonical, matching ProjectMembers enum)
  PROJECT_OWNER: PROJECT_ROLES.OWNER,
  PROJECT_LEAD: PROJECT_ROLES.LEAD,
  PROJECT_MEMBER: PROJECT_ROLES.MEMBER,
  PROJECT_ROLES,

  // Role groups for middleware usage
  ORG_MANAGEMENT: Object.freeze([ORG_ROLES.OWNER, ORG_ROLES.ADMIN]),
  ORG_ALL: Object.freeze([ORG_ROLES.OWNER, ORG_ROLES.ADMIN, ORG_ROLES.USER]),
  PROJECT_MANAGEMENT: Object.freeze([PROJECT_ROLES.OWNER, PROJECT_ROLES.LEAD]),
  PROJECT_ALL: Object.freeze([
    PROJECT_ROLES.OWNER,
    PROJECT_ROLES.LEAD,
    PROJECT_ROLES.MEMBER,
  ]),
});
