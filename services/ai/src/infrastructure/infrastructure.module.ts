import { type DynamicModule, Global, Module } from "@nestjs/common";
import { Database } from "./database.js";
import { ImageService } from "./image-service.js";
import { AI_OPTIONS, type AiOptions } from "./options.js";

/** What every module of the AI service shares. */
@Global()
@Module({})
export class InfrastructureModule {
  static forRoot(options: AiOptions): DynamicModule {
    return {
      module: InfrastructureModule,
      providers: [
        { provide: AI_OPTIONS, useValue: options },
        {
          provide: Database,
          useFactory: () => new Database(options.AI_DATABASE_URL, options.AI_DATABASE_POOL_SIZE),
        },
        {
          provide: ImageService,
          useFactory: () =>
            new ImageService({ url: options.IMAGE_URL, secret: options.INTERNAL_AUTH_SECRET }),
        },
      ],
      exports: [AI_OPTIONS, Database, ImageService],
    };
  }
}
