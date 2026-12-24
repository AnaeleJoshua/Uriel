const asyncHandler = require("../../shared/utils/asyncHandler");
const { ForbiddenError, UnauthorizedError } = require("../../shared/errors");

function ensureSelf(req) {
  const authenticatedUserId = String(req.user?.userId ?? "");
  const targetUserId = String(req.params?.id ?? "");

  if (!authenticatedUserId) {
    throw new UnauthorizedError("Authentication required");
  }

  if (authenticatedUserId !== targetUserId) {
    throw new ForbiddenError("You are not allowed to access another user's profile");
  }

  return authenticatedUserId;
}

class UserController {
  constructor(userService) {
    this.userService = userService;

    this.getUserById = asyncHandler(this.getUserById.bind(this));
    this.updateUser = asyncHandler(this.updateUser.bind(this));
    this.uploadAvatar = asyncHandler(this.uploadAvatar.bind(this));
    this.getAvatar = asyncHandler(this.getAvatar.bind(this));
  }

  async getUserById(req, res) {
    const userId = ensureSelf(req);
    const user = await this.userService.getProfile(userId);

    return res.status(200).json({
      status: "success",
      user,
    });
  }

  async updateUser(req, res) {
    const userId = ensureSelf(req);
    await this.userService.updateProfile(userId, req.body);

    return res.status(200).json({
      status: "success",
      message: "Record updated",
    });
  }

  async uploadAvatar(req, res) {
    const userId = ensureSelf(req);
    const avatarUrl = await this.userService.uploadAvatar(userId, req.file);

    return res.status(200).json({
      status: "success",
      message: "Avatar uploaded successfully",
      avatarUrl,
    });
  }

  async getAvatar(req, res) {
    const userId = ensureSelf(req);
    const avatarUrl = await this.userService.getAvatar(userId);

    return res.status(200).json({
      status: "success",
      data: {
        avatarUrl,
      },
    });
  }
}

module.exports = UserController;
