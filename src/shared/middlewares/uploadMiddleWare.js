const multer = require("multer");
const crypto = require("crypto");
const { CloudinaryStorage } = require("multer-storage-cloudinary");
const cloudinary = require("../../config/cloudinaryConfig");

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

const MIME_TO_EXT = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * Checks leading bytes (magic numbers) to confirm image content matches
 * an allowed image format rather than trusting client-supplied MIME headers alone.
 */
function hasValidImageSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return false;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return true;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return true;
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return true;
  }

  return false;
}

/**
 * Ensures the authenticated caller owns the target avatar route before Multer
 * uploads anything to Cloudinary.
 */
function ensureAvatarOwnership(req, res, next) {
  const authenticatedUserId = String(req.user?.userId ?? "");
  const targetUserId = String(req.params?.id ?? "");

  if (!authenticatedUserId) {
    return res.status(401).json({
      status: "error",
      message: "Authentication required",
    });
  }

  if (targetUserId && authenticatedUserId !== targetUserId) {
    return res.status(403).json({
      status: "error",
      message: "You are not allowed to modify another user's avatar",
    });
  }

  return next();
}

const storage = new CloudinaryStorage({
  cloudinary,
  params: async (req, file) => {
    const ownerId = String(req.user?.userId ?? req.params?.id ?? "unknown");
    const ext = MIME_TO_EXT[file.mimetype] || "jpg";
    const uniqueId = crypto.randomBytes(12).toString("hex");

    return {
      folder: `user_${ownerId}/avatars`,
      public_id: `avatar_${Date.now()}_${uniqueId}`,
      format: ext,
      allowed_formats: ["jpg", "jpeg", "png", "webp"],
      transformation: [
        { width: 400, height: 400, crop: "fill", gravity: "face" },
      ],
    };
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      const err = new Error(
        "Invalid file type. Only JPEG, PNG, and WebP images are allowed.",
      );
      err.statusCode = 400;
      err.isOperational = true;
      return cb(err);
    }
    return cb(null, true);
  },
});

upload.ensureAvatarOwnership = ensureAvatarOwnership;
upload.hasValidImageSignature = hasValidImageSignature;
upload.ALLOWED_MIME_TYPES = ALLOWED_MIME_TYPES;
upload.MAX_FILE_SIZE = MAX_FILE_SIZE;

module.exports = upload;
