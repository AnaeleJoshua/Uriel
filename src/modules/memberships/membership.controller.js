const asyncHandler = require("../../shared/utils/asyncHandler");

class MembershipController {
  constructor(membershipService) {
    this.membershipService = membershipService;

    this.getAllOrganisationUsers = asyncHandler(
      this.getAllOrganisationUsers.bind(this),
    );
    this.addUserToOrganisation = asyncHandler(
      this.addUserToOrganisation.bind(this),
    );
    this.removeUserFromOrganisation = asyncHandler(
      this.removeUserFromOrganisation.bind(this),
    );
    this.leaveOrganisation = asyncHandler(this.leaveOrganisation.bind(this));
    this.assignAdmin = asyncHandler(this.assignAdmin.bind(this));
    this.removeAdmin = asyncHandler(this.removeAdmin.bind(this));
  }

  async getAllOrganisationUsers(req, res) {
    const data = await this.membershipService.getOrganisationUsers(
      req.params.orgId,
    );
    return res.status(200).json({ status: "success", data });
  }

  async addUserToOrganisation(req, res) {
    await this.membershipService.addUser(req.params.orgId, req.body?.userId);
    return res.status(201).json({
      status: "success",
      message: "User successfully added to the organization",
    });
  }

  async removeUserFromOrganisation(req, res) {
    await this.membershipService.removeUser(
      req.params.orgId,
      req.body?.userId,
    );
    return res.status(200).json({
      status: "success",
      message: "User removed successfully",
    });
  }

  async leaveOrganisation(req, res) {
    await this.membershipService.leaveOrganisation(
      req.params.orgId,
      req.user?.userId,
    );
    return res.status(200).json({
      status: "success",
      message: "Successfully left the organization",
    });
  }

  async assignAdmin(req, res) {
    await this.membershipService.assignAdmin(
      req.params.orgId,
      req.body?.userId,
    );
    return res.status(200).json({
      status: "success",
      message: "User successfully assigned as admin to the organization",
    });
  }

  async removeAdmin(req, res) {
    await this.membershipService.removeAdmin(
      req.params.orgId,
      req.body?.userId,
    );
    return res.status(200).json({
      status: "success",
      message: "Admin role removed successfully",
    });
  }
}

module.exports = MembershipController;
