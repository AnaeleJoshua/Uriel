const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const sequelizerc = require("../../.sequelizerc");
const { getSequelize } = require("../../src/config/database");
const db = require("../../src/infrastructure/database/models");

describe("Phase 3, Step 1: Database & migrations alignment", () => {
  it("points .sequelizerc to src/infrastructure/database/{models,migrations}", () => {
    assert.equal(
      sequelizerc["models-path"],
      path.resolve("./src/infrastructure/database/models"),
    );
    assert.equal(
      sequelizerc["migrations-path"],
      path.resolve("./src/infrastructure/database/migrations"),
    );
  });

  it("removes legacy root models/, migrations/, and src/models/modelInit.js", () => {
    assert.equal(fs.existsSync(path.resolve("./models")), false);
    assert.equal(fs.existsSync(path.resolve("./migrations")), false);
    assert.equal(
      fs.existsSync(path.resolve("./src/models/modelInit.js")),
      false,
    );
  });

  it("loads all core and Phase 3 models on the shared Sequelize singleton", () => {
    assert.strictEqual(db.sequelize, getSequelize());

    const expectedModels = [
      "User",
      "Organisation",
      "UserOrganisation",
      "Project",
      "ProjectMember",
      "Task",
      "TaskAssignment",
      "RefreshToken",
      "AuditLog",
      "Notification",
      "Message",
    ];
    for (const modelName of expectedModels) {
      assert.ok(db[modelName], `Expected model ${modelName} to be registered`);
    }
  });

  it("defines valid up/down hooks for new Phase 3 migrations", () => {
    const migrationsDir = path.resolve(
      "./src/infrastructure/database/migrations",
    );
    const phase3Migrations = [
      "20261225030001-create-refresh-tokens.js",
      "20261225030002-create-audit-logs.js",
      "20261225030003-create-notifications.js",
      "20261225030004-create-messages.js",
      "20261225030005-add-partial-and-lookup-indexes.js",
    ];

    for (const file of phase3Migrations) {
      const fullPath = path.join(migrationsDir, file);
      assert.equal(fs.existsSync(fullPath), true, `Missing migration ${file}`);
      const migration = require(fullPath);
      assert.equal(typeof migration.up, "function", `${file} missing up()`);
      assert.equal(typeof migration.down, "function", `${file} missing down()`);
    }
  });
});
