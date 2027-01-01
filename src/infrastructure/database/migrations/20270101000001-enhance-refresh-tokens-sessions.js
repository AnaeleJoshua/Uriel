"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable("refresh_tokens");

    if (!table.familyId) {
      await queryInterface.addColumn("refresh_tokens", "familyId", {
        type: Sequelize.STRING(30),
        allowNull: true,
      });
    }
    if (!table.ipAddress) {
      await queryInterface.addColumn("refresh_tokens", "ipAddress", {
        type: Sequelize.STRING(64),
        allowNull: true,
      });
    }
    if (!table.lastUsedAt) {
      await queryInterface.addColumn("refresh_tokens", "lastUsedAt", {
        type: Sequelize.DATE,
        allowNull: true,
      });
    }

    await queryInterface.sequelize.query(
      'CREATE INDEX IF NOT EXISTS "idx_refresh_family" ON "refresh_tokens" ("familyId");',
    );
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS "idx_refresh_family";',
    );
    const table = await queryInterface.describeTable("refresh_tokens");
    if (table.lastUsedAt) {
      await queryInterface.removeColumn("refresh_tokens", "lastUsedAt");
    }
    if (table.ipAddress) {
      await queryInterface.removeColumn("refresh_tokens", "ipAddress");
    }
    if (table.familyId) {
      await queryInterface.removeColumn("refresh_tokens", "familyId");
    }
  },
};
