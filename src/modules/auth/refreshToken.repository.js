const { Op } = require("sequelize");
const BaseRepository = require("../../shared/repository/BaseRepository");

const SAFE_SESSION_ATTRIBUTES = [
  "tokenId",
  "familyId",
  "deviceInfo",
  "ipAddress",
  "lastUsedAt",
  "expiresAt",
  "createdAt",
];

class RefreshTokenRepository extends BaseRepository {
  constructor(models) {
    super(models.RefreshToken);
    this.models = models;
  }

  async createSession(data, options = {}) {
    return this.create(data, options);
  }

  async findByTokenHash(tokenHash, options = {}) {
    return this.findOne({ token: tokenHash }, options);
  }

  async findByIdForUser(tokenId, userId, options = {}) {
    return this.findOne({ tokenId, userId }, options);
  }

  async listActiveSessionsForUser(userId, now = new Date(), options = {}) {
    return this.model.findAll({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { [Op.gt]: now },
      },
      attributes: SAFE_SESSION_ATTRIBUTES,
      order: [["createdAt", "DESC"]],
      ...options,
    });
  }

  async revokeById(tokenId, userId, revokedAt = new Date(), options = {}) {
    const [updatedCount] = await this.model.update(
      { revokedAt },
      { where: { tokenId, userId, revokedAt: null }, ...options },
    );
    return updatedCount;
  }

  async revokeByTokenHash(tokenHash, revokedAt = new Date(), options = {}) {
    const [updatedCount] = await this.model.update(
      { revokedAt },
      { where: { token: tokenHash, revokedAt: null }, ...options },
    );
    return updatedCount;
  }

  async revokeFamily(familyId, revokedAt = new Date(), options = {}) {
    if (!familyId) return 0;
    const [updatedCount] = await this.model.update(
      { revokedAt },
      { where: { familyId, revokedAt: null }, ...options },
    );
    return updatedCount;
  }

  async revokeAllForUser(userId, revokedAt = new Date(), options = {}) {
    const [updatedCount] = await this.model.update(
      { revokedAt },
      { where: { userId, revokedAt: null }, ...options },
    );
    return updatedCount;
  }

  async deleteExpiredOrRevoked(now = new Date(), options = {}) {
    return this.model.destroy({
      where: {
        [Op.or]: [
          { expiresAt: { [Op.lte]: now } },
          { revokedAt: { [Op.ne]: null } },
        ],
      },
      ...options,
    });
  }
}

module.exports = RefreshTokenRepository;
