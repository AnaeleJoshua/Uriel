const { ORG_ALL } = require("../constants/roles");
const {
  AppError,
  ForbiddenError,
  UnauthorizedError,
} = require("../errors");

/**
 * Factory for organisation RBAC middleware backed by MembershipRepository.
 */
function createAuthorize(membershipRepository) {
  function authorizeRoles(allowedRoles = ORG_ALL) {
    return async (req, res, next) => {
      try {
        const orgId = req.params.orgId || req.params.organisationId;
        const userId = req.user?.userId;

        if (!userId) {
          return next(new UnauthorizedError("Authentication required"));
        }

        if (!orgId) {
          return next(new AppError("Organisation ID is required", 400));
        }

        const membership = await membershipRepository.findMembership(userId, orgId);

        if (!membership) {
          return next(
            new ForbiddenError("You are not a member of this organisation"),
          );
        }

        if (!allowedRoles.includes(membership.role)) {
          return next(new ForbiddenError("Forbidden: insufficient role"));
        }

        req.orgMembership = membership;
        return next();
      } catch (error) {
        return next(error);
      }
    };
  }

  authorizeRoles.requireOrgMember = authorizeRoles(ORG_ALL);
  return authorizeRoles;
}

module.exports = createAuthorize;
