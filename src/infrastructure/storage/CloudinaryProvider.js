const cloudinary = require("../../config/cloudinaryConfig");

/**
 * Infrastructure provider for Cloudinary asset uploads and deletion.
 */
class CloudinaryProvider {
  uploadBuffer(buffer, options) {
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

  async destroy(publicId) {
    if (!publicId) {
      return null;
    }
    return cloudinary.uploader.destroy(publicId);
  }
}

module.exports = new CloudinaryProvider();
