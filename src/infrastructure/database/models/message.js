"use strict";
const { Model } = require("sequelize");
const { createId } = require("@paralleldrive/cuid2");

module.exports = (sequelize, DataTypes) => {
  class Message extends Model {
    static associate(models) {
      Message.belongsTo(models.Organisation, {
        foreignKey: "orgId",
        as: "organisation",
        onDelete: "CASCADE",
      });
      Message.belongsTo(models.User, {
        foreignKey: "senderId",
        as: "sender",
        onDelete: "CASCADE",
      });
      Message.belongsTo(models.Message, {
        foreignKey: "parentId",
        as: "parent",
        onDelete: "SET NULL",
      });
      Message.hasMany(models.Message, {
        foreignKey: "parentId",
        as: "replies",
      });
    }
  }

  Message.init(
    {
      messageId: {
        type: DataTypes.STRING(30),
        primaryKey: true,
        allowNull: false,
        defaultValue: () => createId(),
      },
      orgId: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      channelType: {
        type: DataTypes.ENUM("organisation", "project", "direct"),
        allowNull: false,
      },
      channelId: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      senderId: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      content: {
        type: DataTypes.TEXT,
        allowNull: false,
      },
      parentId: {
        type: DataTypes.STRING(30),
        allowNull: true,
      },
      isEdited: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      deletedAt: {
        type: DataTypes.DATE,
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: "Message",
      tableName: "messages",
      freezeTableName: true,
      paranoid: true,
      timestamps: true,
    },
  );

  return Message;
};
