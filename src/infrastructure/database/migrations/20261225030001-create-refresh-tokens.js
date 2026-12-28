"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("refresh_tokens", {
      tokenId: {
        type: Sequelize.STRING(30),
        primaryKey: true,
        allowNull: false,
      },
      userId: {
        type: Sequelize.STRING,
        allowNull: false,
        references: {
          model: "user_account",
          key: "userId",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      token: {
        type: Sequelize.TEXT,
        allowNull: false,
      },
      deviceInfo: {
        type: Sequelize.STRING(255),
        allowNull: true,
      },
      expiresAt: {
        type: Sequelize.DATE,
        allowNull: false,
      },
      revokedAt: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      createdAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
    });

    await queryInterface.sequelize.query(
      'CREATE INDEX IF NOT EXISTS "idx_refresh_user" ON "refresh_tokens" ("userId");',
    );
    await queryInterface.sequelize.query(
      'CREATE INDEX IF NOT EXISTS "idx_refresh_token" ON "refresh_tokens" ("token");',
    );
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS "idx_refresh_token";',
    );
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS "idx_refresh_user";',
    );
    await queryInterface.dropTable("refresh_tokens");
  },
};
