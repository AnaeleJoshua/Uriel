"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("notifications", {
      notificationId: {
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
      type: {
        type: Sequelize.STRING(50),
        allowNull: false,
      },
      title: {
        type: Sequelize.STRING(255),
        allowNull: false,
      },
      body: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      resourceType: {
        type: Sequelize.STRING(50),
        allowNull: true,
      },
      resourceId: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      isRead: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      readAt: {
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
      'CREATE INDEX IF NOT EXISTS "idx_notif_user_unread" ON "notifications" ("userId", "isRead") WHERE "isRead" = false;',
    );
    await queryInterface.sequelize.query(
      'CREATE INDEX IF NOT EXISTS "idx_notif_user_date" ON "notifications" ("userId", "createdAt" DESC);',
    );
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS "idx_notif_user_date";',
    );
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS "idx_notif_user_unread";',
    );
    await queryInterface.dropTable("notifications");
  },
};
