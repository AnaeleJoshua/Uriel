"use strict";

/**
 * NOTE: Duplicate of 20251016031008-projects.js.
 * Kept idempotent so existing SequelizeMeta histories remain valid while fresh
 * databases can run all migrations cleanly without failing on table creation.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    if (tables.includes("Projects")) {
      return;
    }

    await queryInterface.createTable("Projects", {
      projectId: {
        type: Sequelize.STRING,
        primaryKey: true,
        allowNull: false,
      },
      name: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      description: {
        type: Sequelize.TEXT,
      },
      organisationId: {
        type: Sequelize.STRING,
        allowNull: false,
        references: {
          model: "organisation",
          key: "orgId",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
    });
  },

  async down() {
    // No-op: table lifecycle is owned by 20251016031008-projects.js
  },
};
