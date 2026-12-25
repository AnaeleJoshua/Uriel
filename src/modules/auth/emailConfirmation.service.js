const { hashToken } = require("../../shared/utils/hash");
const { AppError } = require("../../shared/errors");

/**
 * Single responsibility: email address verification flow.
 */
class EmailConfirmationService {
  constructor({ userRepository, tokenService = { hashToken } }) {
    this.userRepository = userRepository;
    this.tokenService = tokenService;
  }

  async confirmEmail(token) {
    if (!token || typeof token !== "string") {
      throw new AppError("Invalid or expired confirmation token", 400);
    }

    const user = await this.userRepository.findByValidConfirmationToken(
      this.tokenService.hashToken(token),
      new Date(),
    );

    if (!user) {
      throw new AppError("Invalid or expired confirmation token", 400);
    }

    user.isVerified = true;
    user.confirmationCode = null;
    user.confirmationExpires = null;
    await user.save();
  }
}

module.exports = EmailConfirmationService;
