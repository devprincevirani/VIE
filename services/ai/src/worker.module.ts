import { type DynamicModule, Module } from "@nestjs/common";
import { OutboxSender } from "@vie/infrastructure";
import { createLoggingModule } from "@vie/observability";
import { type AiOptions, Database, InfrastructureModule } from "./infrastructure/index.js";
import { ExecutionsModule } from "./modules/executions/index.js";

@Module({})
export class WorkerModule {
  static forRoot(options: AiOptions): DynamicModule {
    return {
      module: WorkerModule,
      imports: [
        createLoggingModule({
          service: "ai-worker",
          level: options.LOG_LEVEL,
          destination: options.logDestination,
        }),
        InfrastructureModule.forRoot(options),
        ExecutionsModule,
      ],
      providers: [
        {
          provide: OutboxSender,
          inject: [Database],
          useFactory: ({ client }: Database) =>
            new OutboxSender({ client, redisUrl: options.REDIS_URL, prefix: options.prefix }),
        },
      ],
    };
  }
}
