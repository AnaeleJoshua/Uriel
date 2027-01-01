const { Queue, Worker } = require("bullmq");
const defaultConfig = require("../../config");
const defaultLogger = require("../../config/logger");

const QUEUES = Object.freeze({
  EMAIL: "email",
  AUDIT: "audit",
});

const DEFAULT_JOB_OPTIONS = Object.freeze({
  attempts: 3,
  backoff: { type: "exponential", delay: 2000 },
  removeOnComplete: { count: 1000 },
  removeOnFail: { count: 5000 },
});

/**
 * Converts a redis:// or rediss:// URL into a BullMQ-compatible connection
 * options object with `maxRetriesPerRequest: null` required by workers.
 */
function parseRedisConnection(redisUrl) {
  if (!redisUrl) return null;
  const parsed = new URL(redisUrl);
  const connection = {
    host: parsed.hostname || "127.0.0.1",
    port: parsed.port ? parseInt(parsed.port, 10) : 6379,
    maxRetriesPerRequest: null,
  };
  if (parsed.username) connection.username = decodeURIComponent(parsed.username);
  if (parsed.password) connection.password = decodeURIComponent(parsed.password);
  if (parsed.pathname && parsed.pathname.length > 1) {
    const dbIndex = parseInt(parsed.pathname.slice(1), 10);
    if (Number.isInteger(dbIndex)) connection.db = dbIndex;
  }
  if (parsed.protocol === "rediss:") {
    connection.tls = {};
  }
  return connection;
}

/**
 * BullMQ background job manager supporting lazy queue/worker initialization,
 * graceful degradation when disabled, and full dependency injection for tests.
 */
class QueueManager {
  constructor({
    connection = null,
    redisUrl = defaultConfig.redis?.url,
    logger = defaultLogger,
    QueueClass = Queue,
    WorkerClass = Worker,
    enabled = true,
  } = {}) {
    this.connection = connection || parseRedisConnection(redisUrl);
    this.logger = logger;
    this.QueueClass = QueueClass;
    this.WorkerClass = WorkerClass;
    this.enabled = Boolean(enabled && this.connection);
    this.queues = new Map();
    this.workers = new Map();
  }

  isEnabled() {
    return this.enabled;
  }

  disable() {
    this.enabled = false;
  }

  getQueue(name) {
    if (!this.isEnabled()) {
      return null;
    }
    if (!this.queues.has(name)) {
      const queue = new this.QueueClass(name, {
        connection: this.connection,
        defaultJobOptions: DEFAULT_JOB_OPTIONS,
      });
      this.queues.set(name, queue);
    }
    return this.queues.get(name);
  }

  async enqueue(queueName, jobName, data, opts = {}) {
    if (!this.isEnabled()) {
      this.logger.debug(
        { queueName, jobName },
        "[QueueManager] Disabled; skipping enqueue",
      );
      return null;
    }

    try {
      const queue = this.getQueue(queueName);
      if (!queue) return null;
      const job = await queue.add(jobName, data, opts);
      this.logger.debug(
        { queueName, jobName, jobId: job?.id },
        "[QueueManager] Enqueued job",
      );
      return job;
    } catch (err) {
      this.logger.error(
        {
          queueName,
          jobName,
          err: { name: err.name, message: err.message },
        },
        "[QueueManager] Failed to enqueue job",
      );
      return null;
    }
  }

  registerWorker(queueName, processor, opts = {}) {
    if (!this.isEnabled()) {
      return null;
    }
    if (this.workers.has(queueName)) {
      return this.workers.get(queueName);
    }

    const worker = new this.WorkerClass(queueName, processor, {
      connection: this.connection,
      concurrency: opts.concurrency || 5,
      ...opts,
    });

    if (typeof worker.on === "function") {
      worker.on("completed", (job) => {
        this.logger.debug(
          { queueName, jobId: job?.id, jobName: job?.name },
          "[QueueManager] Job completed",
        );
      });
      worker.on("failed", (job, err) => {
        this.logger.error(
          {
            queueName,
            jobId: job?.id,
            jobName: job?.name,
            err: { name: err?.name, message: err?.message },
          },
          "[QueueManager] Job failed",
        );
      });
    }

    this.workers.set(queueName, worker);
    return worker;
  }

  startDefaultWorkers({ emailProvider, auditLogModel } = {}) {
    if (!this.isEnabled()) {
      return;
    }

    if (emailProvider) {
      this.registerWorker(QUEUES.EMAIL, async (job) => {
        if (job.name === "send-template-email") {
          return emailProvider.sendTemplateEmail(job.data);
        }
        if (typeof emailProvider.sendEmail === "function") {
          return emailProvider.sendEmail(job.data);
        }
        return emailProvider.sendTemplateEmail(job.data);
      });
    }

    if (auditLogModel) {
      this.registerWorker(QUEUES.AUDIT, async (job) => {
        return auditLogModel.create({
          actorId: job.data.actorId ?? null,
          orgId: job.data.orgId ?? null,
          action: job.data.action,
          resourceType: job.data.resourceType,
          resourceId: job.data.resourceId ?? null,
          changes: job.data.changes ?? null,
          ipAddress: job.data.ipAddress ?? null,
          userAgent: job.data.userAgent ?? null,
        });
      });
    }

    this.logger.info(
      { workers: Array.from(this.workers.keys()) },
      "[QueueManager] Default workers registered",
    );
  }

  async close() {
    const closers = [];
    for (const worker of this.workers.values()) {
      if (typeof worker.close === "function") {
        closers.push(worker.close());
      }
    }
    for (const queue of this.queues.values()) {
      if (typeof queue.close === "function") {
        closers.push(queue.close());
      }
    }
    await Promise.allSettled(closers);
    this.workers.clear();
    this.queues.clear();
  }
}

function createQueueManager(options) {
  return new QueueManager(options);
}

module.exports = {
  QueueManager,
  createQueueManager,
  parseRedisConnection,
  QUEUES,
  DEFAULT_JOB_OPTIONS,
};
