import { type DynamicModule, Module } from "@nestjs/common";
import { createLoggingModule, type LoggingOptions } from "@vie/observability";
import { ShutdownLimit } from "@vie/service-kit";
import { InfrastructureModule } from "./infrastructure/index.js";
import { HealthModule } from "./modules/health/index.js";
import { ImagesModule, ImagesWorkerModule } from "./modules/images/index.js";
import type { ImageSettings } from "./settings.js";

export interface AppOptions extends Omit<ImageSettings, "IMAGE_HOST" | "IMAGE_PORT"> {
  /** Start of every key in Redis. Tests use their own, so they never touch the running app. */
  queuePrefix?: string;
  logDestination?: LoggingOptions["destination"];
}

function sharedModules(service: string, options: AppOptions): DynamicModule[] {
  return [
    createLoggingModule({
      service,
      level: options.LOG_LEVEL,
      destination: options.logDestination,
    }),
    InfrastructureModule.forRoot(options),
  ];
}

@Module({})
export class AppModule {
  static forRoot(options: AppOptions): DynamicModule {
    return {
      module: AppModule,
      imports: [...sharedModules("image", options), HealthModule, ImagesModule],
      providers: [ShutdownLimit],
    };
  }
}

@Module({})
export class WorkerModule {
  static forRoot(options: AppOptions): DynamicModule {
    return {
      module: WorkerModule,
      imports: [...sharedModules("image-worker", options), ImagesWorkerModule],
    };
  }
}
