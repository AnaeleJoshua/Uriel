const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const Joi = require("joi");

process.env.NODE_ENV = "test";

const correlationId = require("../../src/shared/middleware/correlationId");
const validate = require("../../src/shared/middleware/validate");
const errorHandler = require("../../src/shared/middleware/errorHandler");
const { NotFoundError, ValidationError } = require("../../src/shared/errors");
const eventBus = require("../../src/shared/events/EventBus");
const {
  registerAllListeners,
  resetRegistry,
} = require("../../src/shared/events/eventRegistry");
const {
  createRateLimiter,
  apiLimiter,
} = require("../../src/shared/middleware/rateLimiter");

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(key, value) {
      this.headers[key] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe("Phase 1: Correlation ID, Joi validation, errorHandler & EventBus", () => {
  it("generates and propagates X-Correlation-Id and req.log", () => {
    const req1 = { headers: {} };
    const res1 = createMockRes();
    let nextCalled = false;

    correlationId(req1, res1, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, true);
    assert.ok(req1.correlationId);
    assert.equal(res1.headers["X-Correlation-Id"], req1.correlationId);
    assert.equal(typeof req1.log.info, "function");

    const req2 = { headers: { "x-correlation-id": "req-abc-123" } };
    const res2 = createMockRes();
    correlationId(req2, res2, () => {});
    assert.equal(req2.correlationId, "req-abc-123");
    assert.equal(res2.headers["X-Correlation-Id"], "req-abc-123");
  });

  it("validates and strips unknown fields with Joi validate() middleware", () => {
    const schema = Joi.object({
      name: Joi.string().trim().min(2).required(),
    });

    const reqOk = { body: { name: "  Uriel ", extra: "ignored" } };
    let passedErr = null;
    validate(schema)(reqOk, createMockRes(), (err) => {
      passedErr = err || null;
    });
    assert.equal(passedErr, null);
    assert.deepEqual(reqOk.body, { name: "Uriel" });

    const reqBad = { body: { name: "A" } };
    validate(schema)(reqBad, createMockRes(), (err) => {
      passedErr = err;
    });
    assert.ok(passedErr instanceof ValidationError);
    assert.equal(passedErr.statusCode, 422);
    assert.ok(Array.isArray(passedErr.details));
    assert.equal(passedErr.details[0].field, "name");
  });

  it("formats operational AppError subclasses and correlationId in errorHandler", () => {
    const res = createMockRes();
    const err = new NotFoundError("Project not found");

    errorHandler(
      err,
      { method: "GET", path: "/api/v1/projects/p1", correlationId: "corr-1" },
      res,
      () => {},
    );

    assert.equal(res.statusCode, 404);
    assert.equal(res.body.status, "error");
    assert.equal(res.body.message, "Project not found");
    assert.equal(res.body.correlationId, "corr-1");
  });

  it("registers listeners idempotently and emits events via EventBus", () => {
    resetRegistry();
    let registerCalls = 0;
    const received = [];

    const registerDemo = () => {
      registerCalls += 1;
      eventBus.once("demo.created", (payload) => received.push(payload));
    };

    registerAllListeners([registerDemo]);
    registerAllListeners([registerDemo]);
    assert.equal(registerCalls, 1);

    eventBus.emit("demo.created", { id: "123" });
    assert.deepEqual(received, [{ id: "123" }]);
    resetRegistry();
  });

  it("enforces rate limits with 429 JSON response and skips /v1/health", async () => {
    const limiter = createRateLimiter({
      windowMs: 60 * 1000,
      max: 2,
      prefix: "rl:test:",
      message: "Limit reached",
    });

    const makeReq = (path = "/v1/users/1") => ({
      ip: "192.0.2.10",
      path,
      headers: {},
      method: "GET",
      correlationId: "corr-rl",
      app: { get: () => false },
    });

    const runLimiter = (mw, req) =>
      new Promise((resolve) => {
        const res = createMockRes();
        res.getHeader = (k) => res.headers[k];
        res.json = (payload) => {
          res.body = payload;
          resolve({ nextCalled: false, res });
          return res;
        };
        mw(req, res, () => resolve({ nextCalled: true, res }));
      });

    const r1 = await runLimiter(limiter, makeReq());
    const r2 = await runLimiter(limiter, makeReq());
    const r3 = await runLimiter(limiter, makeReq());

    assert.equal(r1.nextCalled, true);
    assert.equal(r2.nextCalled, true);
    assert.equal(r3.nextCalled, false);
    assert.equal(r3.res.statusCode, 429);
    assert.equal(r3.res.body.status, "error");
    assert.equal(r3.res.body.message, "Limit reached");
    assert.equal(r3.res.body.correlationId, "corr-rl");

    const healthRes = await runLimiter(apiLimiter, makeReq("/v1/health"));
    assert.equal(healthRes.nextCalled, true);
    assert.equal(healthRes.res.headers["RateLimit-Limit"], undefined);
  });
});
