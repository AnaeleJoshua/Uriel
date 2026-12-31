"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(
      'CREATE INDEX IF NOT EXISTS "idx_org_owner" ON "organisation" ("ownerId");',
    );
    await queryInterface.sequelize.query(
      'CREATE INDEX IF NOT EXISTS "idx_membership_org" ON "user_organisation" ("orgId");',
    );
    await queryInterface.sequelize.query(
      'CREATE INDEX IF NOT EXISTS "idx_membership_user" ON "user_organisation" ("userId");',
    );
    await queryInterface.sequelize.query(
      'CREATE INDEX IF NOT EXISTS "idx_project_org" ON "Projects" ("organisationId");',
    );
    await queryInterface.sequelize.query(
      'CREATE INDEX IF NOT EXISTS "idx_project_active" ON "Projects" ("isArchived") WHERE "isArchived" = false AND "deletedAt" IS NULL;',
    );
    await queryInterface.sequelize.query(
      'CREATE INDEX IF NOT EXISTS "idx_task_project" ON "Tasks" ("projectId");',
    );
    await queryInterface.sequelize.query(
      'CREATE INDEX IF NOT EXISTS "idx_task_status" ON "Tasks" ("projectId", "status");',
    );
    await queryInterface.sequelize.query(
      'CREATE INDEX IF NOT EXISTS "idx_task_due" ON "Tasks" ("dueDate") WHERE "status" != \'done\';',
    );
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query('DROP INDEX IF EXISTS "idx_task_due";');
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS "idx_task_status";',
    );
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS "idx_task_project";',
    );
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS "idx_project_active";',
    );
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS "idx_project_org";',
    );
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS "idx_membership_user";',
    );
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS "idx_membership_org";',
    );
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS "idx_org_owner";',
    );
  },
};
