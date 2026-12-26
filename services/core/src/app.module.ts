import { type DynamicModule, Module } from "@nestjs/common";
import { createLoggingModule, type LoggingOptions } from "@vie/observability";
import { ShutdownLimit } from "@vie/service-kit";
import { InfrastructureModule } from "./infrastructure/index.js";
import { AiOptionsModule } from "./modules/ai-options/index.js";
import { AnalysesModule } from "./modules/analyses/index.js";
import { ImagesModule } from "./modules/images/index.js";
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
        InfrastructureModule.forRoot(options),
        StatusModule,
        ImagesModule,
        AnalysesModule,
        AiOptionsModule,
      ],
      providers: [ShutdownLimit],
    };
  }
}
