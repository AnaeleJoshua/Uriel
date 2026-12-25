const defaultCloudinary = require("../../config/cloudinaryConfig");

/**
 * Infrastructure storage provider backed by Cloudinary.
 * Accepts an injectable `client` matching `{ uploader: { upload_stream, destroy } }`
 * so it can be unit-tested or swapped without touching global configuration.
 */
class CloudinaryProvider {
  constructor({ client = defaultCloudinary } = {}) {
    this.client = client;
  }

  uploadBuffer(buffer, options) {
    return new Promise((resolve, reject) => {
      const stream = this.client.uploader.upload_stream(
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
    return this.client.uploader.destroy(publicId);
  }
}

const defaultProvider = new CloudinaryProvider();
defaultProvider.CloudinaryProvider = CloudinaryProvider;
defaultProvider.createCloudinaryProvider = (options) =>
  new CloudinaryProvider(options);

module.exports = defaultProvider;
