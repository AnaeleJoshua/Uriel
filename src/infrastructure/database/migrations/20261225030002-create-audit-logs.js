"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("audit_logs", {
      logId: {
        type: Sequelize.STRING(30),
        primaryKey: true,
        allowNull: false,
      },
      actorId: {
        type: Sequelize.STRING,
        allowNull: true,
        references: {
          model: "user_account",
          key: "userId",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      orgId: {
        type: Sequelize.STRING,
        allowNull: true,
        references: {
          model: "organisation",
          key: "orgId",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      action: {
        type: Sequelize.STRING(100),
        allowNull: false,
      },
      resourceType: {
        type: Sequelize.STRING(50),
        allowNull: false,
      },
      resourceId: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      changes: {
        type: Sequelize.JSONB,
        allowNull: true,
      },
      ipAddress: {
        type: Sequelize.STRING(64),
        allowNull: true,
      },
      userAgent: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      createdAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
    });

    await queryInterface.sequelize.query(
      'CREATE INDEX IF NOT EXISTS "idx_audit_org" ON "audit_logs" ("orgId", "createdAt" DESC);',
    );
    await queryInterface.sequelize.query(
      'CREATE INDEX IF NOT EXISTS "idx_audit_actor" ON "audit_logs" ("actorId");',
    );
    await queryInterface.sequelize.query(
      'CREATE INDEX IF NOT EXISTS "idx_audit_resource" ON "audit_logs" ("resourceType", "resourceId");',
    );
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS "idx_audit_resource";',
    );
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS "idx_audit_actor";',
    );
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS "idx_audit_org";',
    );
    await queryInterface.dropTable("audit_logs");
  },
};
