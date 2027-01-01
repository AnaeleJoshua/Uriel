const { ORG_ROLES, ORG_MANAGEMENT } = require("../constants/roles");
const {
  AppError,
  ForbiddenError,
  UnauthorizedError,
} = require("../errors");

const PROJECT_MANAGE_ROLES = Object.freeze(["owner", "lead"]);

/**
 * Resolves hybrid org + project access per ADR-002:
 * - Non-member of the parent organisation -> denied.
 * - Organisation `owner` / `admin` -> full project access & member management.
 * - Organisation `user` -> requires active ProjectMember record; `owner`/`lead`
 *   may manage project membership.
 */
async function resolveProjectAccess({
  userId,
  organisationId,
  projectId,
  membershipRepository,
  projectMemberRepository,
  transaction,
}) {
  if (!userId) {
    throw new UnauthorizedError("Authentication required");
  }
  if (!organisationId || !projectId) {
    throw new AppError("Organisation ID and Project ID are required", 400);
  }

  const options = transaction ? { transaction } : undefined;
  const orgMembership = await membershipRepository.findMembership(
    userId,
    organisationId,
    options,
  );

  if (!orgMembership) {
    return {
      allowed: false,
      reason: "You are not a member of this organisation",
      orgMembership: null,
      projectMember: null,
      canManageMembers: false,
    };
  }

  if (ORG_MANAGEMENT.includes(orgMembership.role)) {
    return {
      allowed: true,
      orgMembership,
      projectMember: null,
      canManageMembers: true,
    };
  }

  if (!projectMemberRepository) {
    return {
      allowed: true,
      orgMembership,
      projectMember: null,
      canManageMembers: false,
    };
  }

  const finder =
    typeof projectMemberRepository.findActiveMembership === "function"
      ? () =>
          projectMemberRepository.findActiveMembership(
            projectId,
            userId,
            options,
          )
      : () =>
          projectMemberRepository.findOne(
            { projectId, userId, isActive: true },
            options,
          );

  const projectMember = await finder();
  if (!projectMember) {
    return {
      allowed: false,
      reason: "You are not a member of this project",
      orgMembership,
      projectMember: null,
      canManageMembers: false,
    };
  }

  return {
    allowed: true,
    orgMembership,
    projectMember,
    canManageMembers: PROJECT_MANAGE_ROLES.includes(projectMember.role),
  };
}

function createProjectAccessMiddleware({
  membershipRepository,
  projectMemberRepository,
}) {
  function requireProjectAccess({ manageMembers = false } = {}) {
    return async (req, res, next) => {
      try {
        const userId = req.user?.userId;
        const organisationId = req.params.organisationId || req.params.orgId;
        const projectId = req.params.projectId;

        const access = await resolveProjectAccess({
          userId,
          organisationId,
          projectId,
          membershipRepository,
          projectMemberRepository,
        });

        if (!access.allowed) {
          return next(new ForbiddenError(access.reason));
        }

        if (manageMembers && !access.canManageMembers) {
          return next(
            new ForbiddenError(
              "Forbidden: project owner/lead or organisation admin role required",
            ),
          );
        }

        req.orgMembership = access.orgMembership;
        req.projectMember = access.projectMember;
        req.projectAccess = access;
        return next();
      } catch (err) {
        return next(err);
      }
    };
  }

  requireProjectAccess.member = requireProjectAccess({ manageMembers: false });
  requireProjectAccess.manager = requireProjectAccess({ manageMembers: true });
  return requireProjectAccess;
}

module.exports = {
  PROJECT_MANAGE_ROLES,
  resolveProjectAccess,
  createProjectAccessMiddleware,
  ORG_ROLES,
};
