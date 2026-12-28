"use strict";
const { Model } = require("sequelize");
const { createId } = require("@paralleldrive/cuid2");

module.exports = (sequelize, DataTypes) => {
  class AuditLog extends Model {
    static associate(models) {
      AuditLog.belongsTo(models.User, {
        foreignKey: "actorId",
        as: "actor",
        onDelete: "SET NULL",
      });
      AuditLog.belongsTo(models.Organisation, {
        foreignKey: "orgId",
        as: "organisation",
        onDelete: "SET NULL",
      });
    }
  }

  AuditLog.init(
    {
      logId: {
        type: DataTypes.STRING(30),
        primaryKey: true,
        allowNull: false,
        defaultValue: () => createId(),
      },
      actorId: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      orgId: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      action: {
        type: DataTypes.STRING(100),
        allowNull: false,
      },
      resourceType: {
        type: DataTypes.STRING(50),
        allowNull: false,
      },
      resourceId: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      changes: {
        type: DataTypes.JSONB,
        allowNull: true,
      },
      ipAddress: {
        type: DataTypes.STRING(64),
        allowNull: true,
      },
      userAgent: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: "AuditLog",
      tableName: "audit_logs",
      freezeTableName: true,
      updatedAt: false,
    },
  );

  return AuditLog;
};
