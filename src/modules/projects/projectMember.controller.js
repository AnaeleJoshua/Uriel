const asyncHandler = require("../../shared/utils/asyncHandler");

class ProjectMemberController {
  constructor(projectMemberService) {
    this.projectMemberService = projectMemberService;

    this.listMembers = asyncHandler(this.listMembers.bind(this));
    this.addMember = asyncHandler(this.addMember.bind(this));
    this.updateMemberRole = asyncHandler(this.updateMemberRole.bind(this));
    this.removeMember = asyncHandler(this.removeMember.bind(this));
  }

  async listMembers(req, res) {
    const members = await this.projectMemberService.listMembers(
      req.params.organisationId,
      req.params.projectId,
    );
    return res.status(200).json({ status: "success", data: members });
  }

  async addMember(req, res) {
    const member = await this.projectMemberService.addMember(
      req.params.organisationId,
      req.params.projectId,
      req.body,
    );
    return res.status(201).json({
      status: "success",
      message: "Project member added successfully",
      data: member,
    });
  }

  async updateMemberRole(req, res) {
    const member = await this.projectMemberService.updateMemberRole(
      req.params.organisationId,
      req.params.projectId,
      req.params.userId,
      req.body.role,
    );
    return res.status(200).json({
      status: "success",
      message: "Project member role updated successfully",
      data: member,
    });
  }

  async removeMember(req, res) {
    await this.projectMemberService.removeMember(
      req.params.organisationId,
      req.params.projectId,
      req.params.userId,
      req.user.userId,
    );
    return res.status(200).json({
      status: "success",
      message: "Project member removed successfully",
    });
  }
}

module.exports = ProjectMemberController;
