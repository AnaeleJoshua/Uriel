const UserService = require("./user.service");
const logger = require("../../config/logger");

class UserController {
  constructor(service) {
    this.service = service;
  }

  getUserById = async (req, res) => {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ status: "error", message: "Authentication required" });
    }
    try {
      const { user, organisations } = await this.service.getUserById(userId);
      return res.status(200).json({
        status: "success",
        user: {
          userId: user.userId,
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          phone: user.phone,
          organisations,
        },
      });
    } catch (error) {
      logger.error({ err: { name: error.name, message: error.message } }, "Error getting current user");
      return res.status(error.statusCode || 404).json({
        status: "error",
        message: error.statusCode ? error.message : "User not found",
      });
    }
  };

  updateUser = async (req, res) => {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ status: "error", message: "Authentication required" });
    }
    try {
      const updatedUser = await this.service.updateUser(userId, req.body);
      return res.status(200).json({
        status: "success",
        data: {
          userId: updatedUser.userId,
          firstName: updatedUser.firstName,
          lastName: updatedUser.lastName,
          phone: updatedUser.phone,
        },
      });
    } catch (error) {
      logger.error({ err: { name: error.name, message: error.message } }, "Error updating current user");
      return res.status(error.statusCode || 400).json({
        status: "error",
        message: error.statusCode ? error.message : "Failed to update user",
      });
    }
  };
}

module.exports = async function createController() {
  const service = await UserService();
  return new UserController(service);
};
