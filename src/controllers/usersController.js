const dbInitialization = require("../models/modelInit");
const cloudinary = require("../config/cloudinaryConfig");
const logger = require("../config/logger");

function ensureSelf(req, res) {
  const authenticatedUserId = String(req.user?.userId ?? "");
  const targetUserId = String(req.params?.id ?? "");

  if (!authenticatedUserId) {
    res.status(401).json({
      status: "error",
      message: "Authentication required",
    });
    return false;
  }

  if (authenticatedUserId !== targetUserId) {
    res.status(403).json({
      status: "error",
      message: "You are not allowed to access another user's profile",
    });
    return false;
  }

  return true;
}

const ALLOWED_UPDATE_FIELDS = ["firstName", "lastName", "phone"];

module.exports = {
  // Get authenticated user's profile by ID (ownership enforced)
  getUserById: async (req, res) => {
    if (!ensureSelf(req, res)) return;

    const { sequelize, models } = await dbInitialization;
    const { User, Organisation } = models;
    const { id } = req.params;

    const transaction = await sequelize.transaction();

    try {
      const user = await User.findOne({
        where: { userId: id },
        attributes: ["userId", "firstName", "lastName", "email", "phone", "displayImage", "isVerified"],
        transaction,
      });

      if (!user) {
        await transaction.rollback();
        return res.status(404).json({
          status: "error",
          message: "User not found",
        });
      }

      const organisations = await Organisation.findAll({
        attributes: ["orgId", "orgName", "description"],
        include: {
          model: User,
          where: { userId: id },
          attributes: [],
        },
        transaction,
      });

      await transaction.commit();
      return res.status(200).json({
        status: "success",
        user: {
          userId: user.userId,
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          phone: user.phone,
          displayImage: user.displayImage,
          isVerified: user.isVerified,
          organisations,
        },
      });
    } catch (error) {
      await transaction.rollback();
      logger.error(
        { err: { name: error.name, message: error.message }, userId: req.user?.userId },
        "Error fetching user profile",
      );
      return res.status(500).json({
        status: "error",
        message: "An error occurred while fetching user",
      });
    }
  },

  // Update authenticated user's permitted profile fields only
  updateUser: async (req, res) => {
    if (!ensureSelf(req, res)) return;

    const { models, sequelize } = await dbInitialization;
    const { User } = models;
    const { id } = req.params;

    const updates = {};
    for (const field of ALLOWED_UPDATE_FIELDS) {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        status: "error",
        message: "No permitted profile fields provided for update",
      });
    }

    const transaction = await sequelize.transaction();

    try {
      const [updatedRows] = await User.update(updates, {
        where: { userId: id },
        transaction,
      });

      if (!updatedRows) {
        await transaction.rollback();
        return res.status(404).json({
          status: "error",
          message: "User not found",
        });
      }

      await transaction.commit();
      return res.status(200).json({
        status: "success",
        message: "Record updated",
      });
    } catch (err) {
      await transaction.rollback();
      logger.error(
        { err: { name: err.name, message: err.message }, userId: req.user?.userId },
        "Error updating user profile",
      );
      return res.status(500).json({
        status: "error",
        message: "Failed to update record",
      });
    }
  },

  // Upload avatar for authenticated user only
  uploadAvatar: async (req, res) => {
    if (!ensureSelf(req, res)) return;

    const { file } = req;
    const id = String(req.user.userId);

    if (!file) {
      return res.status(400).json({
        status: "error",
        message: "No file uploaded",
      });
    }

    const { sequelize, models } = await dbInitialization;
    const { User } = models;
    const fileUrl = file.path;
    const transaction = await sequelize.transaction();

    try {
      const existingUser = await User.findOne({
        where: { userId: id },
        transaction,
      });

      if (!existingUser) {
        await transaction.rollback();
        if (file.filename) {
          await cloudinary.uploader.destroy(file.filename).catch(() => {});
        }
        return res.status(404).json({
          status: "error",
          message: "User not found",
        });
      }

      const previousImage = existingUser.displayImage;

      existingUser.displayImage = fileUrl;
      await existingUser.save({ transaction });
      await transaction.commit();

      // Clean up old avatar after DB commit so a failed commit never loses the previous image
      if (previousImage) {
        const publicId = previousImage.split("/").slice(-1)[0].split(".")[0];
        if (publicId) {
          await cloudinary.uploader
            .destroy(`user_${id}/avatars/${publicId}`)
            .catch(() => {});
        }
      }

      return res.status(200).json({
        status: "success",
        message: "Avatar uploaded successfully",
        avatarUrl: fileUrl,
      });
    } catch (err) {
      await transaction.rollback();
      logger.error(
        { err: { name: err.name, message: err.message }, userId: id },
        "Avatar upload failed",
      );

      if (file.filename) {
        await cloudinary.uploader.destroy(file.filename).catch((cleanupErr) => {
          logger.error(
            { err: { name: cleanupErr.name, message: cleanupErr.message }, userId: id },
            "Failed to clean up Cloudinary upload",
          );
        });
      }

      return res.status(500).json({
        status: "error",
        message: "File upload failed",
      });
    }
  },

  // Get avatar URL for authenticated user only
  getAvatar: async (req, res) => {
    if (!ensureSelf(req, res)) return;

    const { models } = await dbInitialization;
    const { User } = models;
    const { id } = req.params;

    try {
      const user = await User.findOne({
        where: { userId: id },
        attributes: ["displayImage"],
      });

      if (!user || !user.displayImage) {
        return res.status(404).json({
          status: "error",
          message: "Avatar not found",
        });
      }

      return res.status(200).json({
        status: "success",
        data: {
          avatarUrl: user.displayImage,
        },
      });
    } catch (err) {
      logger.error(
        { err: { name: err.name, message: err.message }, userId: req.user?.userId },
        "Failed to fetch avatar",
      );
      return res.status(500).json({
        status: "error",
        message: "Failed to fetch avatar",
      });
    }
  },

  confirmEmail: async (req, res) => {
    return res.status(200).json({
      status: "success",
      message: "Email confirmation placeholder",
    });
  },
};
