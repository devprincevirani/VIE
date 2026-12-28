import { type DynamicModule, Global, Module } from "@nestjs/common";
import { timeLimit } from "@vie/infrastructure";
import type { CoreSettings } from "../settings.js";
import { Database } from "./database.js";
import { AiService, ImageService } from "./internal-services.js";
import { RedisConnection } from "./redis.js";

export type InfrastructureOptions = Pick<
  CoreSettings,
  | "CORE_DATABASE_URL"
  | "CORE_DATABASE_POOL_SIZE"
  | "REDIS_URL"
  | "IMAGE_URL"
  | "AI_URL"
  | "INTERNAL_AUTH_SECRET"
>;

/** The connections that every module of Core shares. */
@Global()
@Module({})
export class InfrastructureModule {
  static forRoot(options: InfrastructureOptions): DynamicModule {
    const calls = { from: "core", secret: options.INTERNAL_AUTH_SECRET } as const;
    return {
      module: InfrastructureModule,
      providers: [
        {
          provide: Database,
          useFactory: () =>
            new Database(options.CORE_DATABASE_URL, options.CORE_DATABASE_POOL_SIZE),
        },
        { provide: RedisConnection, useFactory: () => new RedisConnection(options.REDIS_URL) },
        {
          provide: ImageService,
          useFactory: () => new ImageService({ ...calls, to: "image", baseUrl: options.IMAGE_URL }),
        },
        {
          provide: AiService,
          useFactory: () =>
            // The page waits for this answer, so do not wait long.
            new AiService({
              ...calls,
              to: "ai",
              baseUrl: options.AI_URL,
              timeoutMs: timeLimit(3_000),
            }),
        },
      ],
      exports: [Database, RedisConnection, ImageService, AiService],
    };
  }
}
