import { type DynamicModule, Module } from "@nestjs/common";
import { createLoggingModule } from "@vie/observability";
import { ShutdownLimit } from "@vie/service-kit";
import { type AiOptions, InfrastructureModule } from "./infrastructure/index.js";
import { DeploymentsModule } from "./modules/deployments/index.js";
import { StatusModule } from "./modules/status/index.js";

@Module({})
export class AppModule {
  static forRoot(options: AiOptions): DynamicModule {
    return {
      module: AppModule,
      imports: [
        createLoggingModule({
          service: "ai",
          level: options.LOG_LEVEL,
          destination: options.logDestination,
        }),
        InfrastructureModule.forRoot(options),
        DeploymentsModule,
        StatusModule,
      ],
      providers: [ShutdownLimit],
    };
  }
}
