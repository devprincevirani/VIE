import { type DynamicModule, Module } from "@nestjs/common";
import { createLoggingModule, type LoggingOptions } from "@vie/observability";
import { ShutdownLimit } from "@vie/service-kit";
import { InfrastructureModule } from "./infrastructure/index.js";
import { AccountsModule } from "./modules/accounts/index.js";
import { AiModelsModule } from "./modules/ai-models/index.js";
import { AnalysesModule } from "./modules/analyses/index.js";
import { ImagesModule } from "./modules/images/index.js";
import { StatusModule } from "./modules/status/index.js";
import { TEST_ORGANIZATION_ID } from "./request-context.js";
import type { CoreSettings } from "./settings.js";

export interface AppOptions extends Omit<CoreSettings, "CORE_HOST" | "CORE_PORT"> {
  logDestination?: LoggingOptions["destination"];
  /** Start of every key in Redis. Tests use their own, so they never touch the running app. */
  prefix?: string;
  /** The organization of everyone who has an account. Tests of the first start use their own. */
  organizationId?: string;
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
        AccountsModule.forRoot({
          organizationId: options.organizationId ?? TEST_ORGANIZATION_ID,
          isPublic: options.CORE_PUBLIC_HOST !== undefined,
          isBehindCloudflare: options.CORE_PUBLIC_HOST?.endsWith(".onrender.com") ?? false,
          setupPassword: options.CORE_SETUP_PASSWORD,
          prefix: options.prefix ?? "vie",
        }),
        StatusModule,
        ImagesModule,
        AnalysesModule,
        AiModelsModule,
      ],
      providers: [ShutdownLimit],
    };
  }
}
