import { type DynamicModule, Module } from "@nestjs/common";
import { createLoggingModule, type LoggingOptions } from "@vie/observability";
import { ShutdownLimit } from "@vie/service-kit";
import { InfrastructureModule } from "./infrastructure/index.js";
import { StatusModule } from "./modules/status/index.js";
import type { CoreSettings } from "./settings.js";

export interface AppOptions extends Omit<CoreSettings, "CORE_HOST" | "CORE_PORT"> {
  logDestination?: LoggingOptions["destination"];
}

@Module({})
export class AppModule {
  static forRoot(options: AppOptions): DynamicModule {
    return {
      module: AppModule,
      imports: [
        createLoggingModule({
          service: "core",
          level: options.LOG_LEVEL,
          destination: options.logDestination,
        }),
        InfrastructureModule.forRoot({
          databaseUrl: options.CORE_DATABASE_URL,
          databasePoolSize: options.CORE_DATABASE_POOL_SIZE,
          redisUrl: options.REDIS_URL,
        }),
        StatusModule,
      ],
      providers: [ShutdownLimit],
    };
  }
}
