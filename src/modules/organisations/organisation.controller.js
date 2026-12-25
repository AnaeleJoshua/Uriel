const asyncHandler = require("../../shared/utils/asyncHandler");

class OrganisationController {
  constructor(organisationService) {
    this.organisationService = organisationService;

    this.getOrganisationById = asyncHandler(
      this.getOrganisationById.bind(this),
    );
    this.getAllOrganisation = asyncHandler(this.getAllOrganisation.bind(this));
    this.newOrganisation = asyncHandler(this.newOrganisation.bind(this));
  }

  async getOrganisationById(req, res) {
    const data = await this.organisationService.getOrganisationById(
      req.params.orgId,
    );
    return res.status(200).json({ status: "success", data });
  }

  async getAllOrganisation(req, res) {
    const data = await this.organisationService.getAllOrganisations(
      req.user.userId,
    );
    return res.status(200).json({ status: "success", data });
  }

  async newOrganisation(req, res) {
    const data = await this.organisationService.createOrganisation(
      req.user.userId,
      req.body,
    );
    return res.status(201).json({
      status: "success",
      message: "Organization created successfully",
      data,
    });
  }
}

module.exports = OrganisationController;
