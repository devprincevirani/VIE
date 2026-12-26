import { type DynamicModule, Module } from "@nestjs/common";
import { MessageReceiver, OutboxSender } from "@vie/infrastructure";
import { createLoggingModule } from "@vie/observability";
import type { AppOptions } from "./app.module.js";
import { Database, InfrastructureModule, RegularTask } from "./infrastructure/index.js";
import { AnalysesModule, AnalysisMessages, CheckAnalyses } from "./modules/analyses/index.js";
import { TEST_ORGANIZATION_ID } from "./request-context.js";

const CHECK_INTERVAL_MS = 10_000;

export interface WorkerOptions extends AppOptions {
  /** Start of every key in Redis. Tests use their own, so they never touch the running app. */
  prefix?: string;
}

/** Work that no request waits for. Several copies can run at once. */
@Module({})
export class WorkerModule {
  static forRoot(options: WorkerOptions): DynamicModule {
    const queue = {
      redisUrl: options.REDIS_URL,
      ...(options.prefix && { prefix: options.prefix }),
    };
    return {
      module: WorkerModule,
      imports: [
        createLoggingModule({
          service: "core-worker",
          level: options.LOG_LEVEL,
          destination: options.logDestination,
        }),
        InfrastructureModule.forRoot(options),
        AnalysesModule,
      ],
      providers: [
        {
          provide: OutboxSender,
          inject: [Database],
          useFactory: ({ client }: Database) => new OutboxSender({ ...queue, client }),
        },
        {
          provide: MessageReceiver,
          inject: [Database, AnalysisMessages],
          useFactory: ({ client }: Database, { handlers }: AnalysisMessages) =>
            new MessageReceiver({ ...queue, service: "core", client, handlers }),
        },
        {
          provide: RegularTask,
          inject: [CheckAnalyses],
          useFactory: (check: CheckAnalyses) =>
            new RegularTask("Checking analyses", CHECK_INTERVAL_MS, () =>
              // There is only one organization until M4.
              check.run(TEST_ORGANIZATION_ID),
            ),
        },
      ],
    };
  }
}
