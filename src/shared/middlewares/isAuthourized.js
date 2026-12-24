const dbInitialization = require("../../models/modelInit");
const logger = require("../../config/logger");
const { ORG_ALL } = require("../constants/roles");

function authorizeRoles(allowedRoles = ORG_ALL) {
  return async (req, res, next) => {
    try {
      const { orgId } = req.params;
      const userId = req.user?.userId;

      if (!userId) {
        return res.status(401).json({
          status: "error",
          message: "Authentication required",
        });
      }

      if (!orgId) {
        return res.status(400).json({
          status: "error",
          message: "Organisation ID is required",
        });
      }

      const { models } = await dbInitialization;
      const { UserOrganisation } = models;

      const membership = await UserOrganisation.findOne({
        where: { userId, orgId },
        attributes: ["userId", "orgId", "role"],
      });

      if (!membership) {
        return res.status(403).json({
          status: "error",
          message: "You are not a member of this organisation",
        });
      }

      if (!allowedRoles.includes(membership.role)) {
        return res.status(403).json({
          status: "error",
          message: "Forbidden: insufficient role",
        });
      }

      req.orgMembership = membership;
      return next();
    } catch (error) {
      logger.error(
        {
          path: req.path,
          orgId: req.params?.orgId,
          userId: req.user?.userId,
          err: { name: error.name, message: error.message },
        },
        "Organisation authorization check failed",
      );
      return res.status(500).json({
        status: "error",
        message: "Internal server error",
      });
    }
  };
}

authorizeRoles.requireOrgMember = authorizeRoles(ORG_ALL);

module.exports = authorizeRoles;
