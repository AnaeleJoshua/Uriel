const multer = require("multer");
const crypto = require("crypto");
const cloudinary = require("../../config/cloudinaryConfig");

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

const MIME_TO_EXT = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * Inspects leading bytes (magic numbers) to detect the actual image MIME type.
 * Returns null if the buffer does not match JPEG, PNG, or WebP signatures.
 */
function detectImageMimeType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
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
    return "image/png";
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

/**
 * Checks leading bytes (magic numbers) to confirm image content matches
 * an allowed image format (and optionally the declared MIME type) rather than
 * trusting client-supplied MIME headers alone.
 */
function hasValidImageSignature(buffer, expectedMimeType) {
  const detectedMimeType = detectImageMimeType(buffer);
  if (!detectedMimeType) {
    return false;
  }
  if (expectedMimeType) {
    return detectedMimeType === expectedMimeType;
  }
  return true;
}

/**
 * Ensures the authenticated caller owns the target avatar route before Multer
 * buffers or uploads anything to Cloudinary.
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

function uploadBufferToCloudinary(buffer, options) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      options,
      (uploadErr, result) => {
        if (uploadErr) {
          return reject(uploadErr);
        }
        if (!result || (!result.secure_url && !result.url)) {
          return reject(new Error("Cloudinary upload returned no URL"));
        }
        return resolve(result);
      },
    );
    stream.on("error", reject);
    stream.end(buffer);
  });
}

const memoryUpload = multer({
  storage: multer.memoryStorage(),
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

const upload = {
  single(fieldName) {
    const parseSingle = memoryUpload.single(fieldName);

    return (req, res, next) => {
      parseSingle(req, res, async (multerErr) => {
        if (multerErr) {
          return next(multerErr);
        }

        if (!req.file) {
          return next();
        }

        const detectedMimeType = detectImageMimeType(req.file.buffer);
        if (!detectedMimeType || detectedMimeType !== req.file.mimetype) {
          const err = new Error(
            "Invalid file content. Uploaded file does not match its declared image type.",
          );
          err.statusCode = 400;
          err.isOperational = true;
          return next(err);
        }

        const ownerId = String(req.user?.userId ?? req.params?.id ?? "unknown");
        const ext = MIME_TO_EXT[detectedMimeType] || "jpg";
        const uniqueId = crypto.randomBytes(12).toString("hex");

        try {
          const result = await uploadBufferToCloudinary(req.file.buffer, {
            folder: `user_${ownerId}/avatars`,
            public_id: `avatar_${Date.now()}_${uniqueId}`,
            format: ext,
            allowed_formats: ["jpg", "jpeg", "png", "webp"],
            transformation: [
              { width: 400, height: 400, crop: "fill", gravity: "face" },
            ],
          });

          req.file.path = result.secure_url || result.url;
          req.file.filename = result.public_id;
          return next();
        } catch (uploadErr) {
          return next(uploadErr);
        }
      });
    };
  },
  ensureAvatarOwnership,
  detectImageMimeType,
  hasValidImageSignature,
  ALLOWED_MIME_TYPES,
  MAX_FILE_SIZE,
};

module.exports = upload;
