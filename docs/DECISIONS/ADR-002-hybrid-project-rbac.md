# ADR-002: Hybrid Organisation & Project RBAC Model

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

Previously, `/api/v1/projects/:organisationId/*` checked only organisation-level membership (`UserOrganisation`), while `/api/v1/tasks/*` checked authentication only. As teams grow, not every regular organisation member should automatically access every project inside an organisation.

## Decision

Adopt a **two-level hybrid authorization model**:

1. **Organisation-level (`UserOrganisation.role`: `owner` | `admin` | `user`)**
   - `owner` and `admin` implicitly have access to all projects and tasks within their organisation (and can manage organisation membership and archive/unarchive/delete projects).
   - `owner` alone can promote/demote admins and transfer ownership.
2. **Project-level (`ProjectMember.role`: `owner` | `lead` | `member`)**
   - Regular organisation members (`role === "user"`) require an **active** `ProjectMember` record (`isActive: true`) to read/update a project or access its tasks.
   - Project `owner`/`lead` (or org `owner`/`admin`) can manage project membership.
   - The last active project `owner` cannot be removed or demoted.
   - Every task assignee and project member **must** belong to the parent organisation (no cross-tenant membership or assignment).

## Consequences

- Fixes task BOLA vulnerabilities completely while preserving full visibility for org `owner`/`admin`.
- Enables private/restricted projects within a shared organisation without needing separate organisations.
- Requires keeping `ProjectMember` records synchronized with `/project` Socket.IO room authorization via domain events.
