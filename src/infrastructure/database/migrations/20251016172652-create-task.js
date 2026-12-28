"use strict";

/**
 * NOTE: Duplicate of 20251016031019-task.js.
 * Kept idempotent so existing SequelizeMeta histories remain valid while fresh
 * databases can run all migrations cleanly without failing on table creation.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    if (tables.includes("Tasks")) {
      return;
    }

    await queryInterface.createTable("Tasks", {
      taskId: {
        type: Sequelize.STRING,
        primaryKey: true,
        allowNull: false,
      },
      title: { type: Sequelize.STRING, allowNull: false },
      description: { type: Sequelize.TEXT },
      status: {
        type: Sequelize.ENUM("todo", "in_progress", "done"),
        defaultValue: "todo",
      },
      dueDate: { type: Sequelize.DATE },
      projectId: {
        type: Sequelize.STRING,
        allowNull: false,
        references: { model: "Projects", key: "projectId" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      createdBy: {
        type: Sequelize.STRING,
        allowNull: false,
        references: { model: "user_account", key: "userId" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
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
    // No-op: table lifecycle is owned by 20251016031019-task.js
  },
};
