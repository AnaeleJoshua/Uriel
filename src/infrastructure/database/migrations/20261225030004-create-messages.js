"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("messages", {
      messageId: {
        type: Sequelize.STRING(30),
        primaryKey: true,
        allowNull: false,
      },
      orgId: {
        type: Sequelize.STRING,
        allowNull: false,
        references: {
          model: "organisation",
          key: "orgId",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      channelType: {
        type: Sequelize.ENUM("organisation", "project", "direct"),
        allowNull: false,
      },
      channelId: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      senderId: {
        type: Sequelize.STRING,
        allowNull: false,
        references: {
          model: "user_account",
          key: "userId",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      content: {
        type: Sequelize.TEXT,
        allowNull: false,
      },
      parentId: {
        type: Sequelize.STRING(30),
        allowNull: true,
        references: {
          model: "messages",
          key: "messageId",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      isEdited: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      deletedAt: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      createdAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
      updatedAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
    });

    await queryInterface.sequelize.query(
      'CREATE INDEX IF NOT EXISTS "idx_msg_channel" ON "messages" ("channelType", "channelId", "createdAt" DESC);',
    );
    await queryInterface.sequelize.query(
      'CREATE INDEX IF NOT EXISTS "idx_msg_sender" ON "messages" ("senderId");',
    );
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS "idx_msg_sender";',
    );
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS "idx_msg_channel";',
    );
    await queryInterface.dropTable("messages");
    await queryInterface.sequelize.query(
      'DROP TYPE IF EXISTS "enum_messages_channelType";',
    );
  },
};
