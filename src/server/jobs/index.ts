import { PgBoss } from "pg-boss";

import { logger } from "~/server/logger";

export type JobName = "billing.reminder" | "email.send" | (string & {});

export type JobPayload = Record<string, unknown>;

export type JobHandler<T extends JobPayload = JobPayload> = (
  payload: T,
) => Promise<void>;

export interface JobQueue {
  enqueue<T extends JobPayload>(
    name: JobName,
    payload: T,
    options?: { startAfter?: Date },
  ): Promise<string | null>;
  register<T extends JobPayload>(name: JobName, handler: JobHandler<T>): void;
  start(): Promise<void>;
  stop(): Promise<void>;
}

const handlers = new Map<JobName, JobHandler>();
const globalForJobs = globalThis as unknown as {
  jobBoss?: PgBoss;
  jobBossStarted?: Promise<void>;
};

function getBoss() {
  if (!process.env.DATABASE_URL) return null;

  if (!globalForJobs.jobBoss) {
    const boss = new PgBoss({
      connectionString: process.env.DATABASE_URL,
      schema: "pgboss",
    });
    boss.on("error", (err) => logger.error({ err }, "pg-boss error"));
    globalForJobs.jobBoss = boss;
  }

  return globalForJobs.jobBoss;
}

export const jobQueue: JobQueue = {
  async enqueue(name, payload, options) {
    const boss = getBoss();
    if (!boss) {
      logger.warn({ job: name }, "Job queue unavailable: DATABASE_URL missing");
      return null;
    }

    await this.start();
    const id = await boss.send(name, payload, {
      startAfter: options?.startAfter,
      retryLimit: 3,
      expireInSeconds: 600,
    });
    return id ?? null;
  },

  register(name, handler) {
    handlers.set(name, handler as JobHandler);
  },

  async start() {
    const boss = getBoss();
    if (!boss) return;

    if (!globalForJobs.jobBossStarted) {
      globalForJobs.jobBossStarted = boss.start().then(async () => {
        for (const [name] of handlers) {
          await boss.createQueue(name);
        }
      });
    }

    await globalForJobs.jobBossStarted;

    for (const [name, handler] of handlers) {
      await boss.work(name, async (jobs) => {
        for (const job of jobs) {
          await handler(job.data as JobPayload);
        }
      });
    }
  },

  async stop() {
    const boss = globalForJobs.jobBoss;
    if (!boss) return;
    await boss.stop({ graceful: true });
    globalForJobs.jobBoss = undefined;
    globalForJobs.jobBossStarted = undefined;
  },
};
