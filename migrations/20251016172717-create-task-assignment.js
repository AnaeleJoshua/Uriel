"use strict";

/**
 * NOTE: Duplicate of 20251016031041-taskassignment.js (and previously contained
 * broken FK target keys `tasId` and `user_account.projectId`).
 * Kept idempotent with corrected FK keys so existing SequelizeMeta histories
 * remain valid while fresh databases migrate cleanly.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    if (tables.includes("TaskAssignments")) {
      return;
    }

    await queryInterface.createTable("TaskAssignments", {
      taskAssignmentId: {
        type: Sequelize.STRING,
        primaryKey: true,
        allowNull: false,
      },
      taskId: {
        type: Sequelize.STRING,
        allowNull: false,
        references: { model: "Tasks", key: "taskId" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      userId: {
        type: Sequelize.STRING,
        allowNull: false,
        references: { model: "user_account", key: "userId" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      assignedAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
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
    // No-op: table lifecycle is owned by 20251016031041-taskassignment.js
  },
};
