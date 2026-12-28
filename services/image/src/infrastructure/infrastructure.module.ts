import { type DynamicModule, Global, Module } from "@nestjs/common";
import type { ImageSettings } from "../settings.js";
import { FileStorage, LocalFileStorage } from "../storage/index.js";
import { Database } from "./database.js";
import { INTERNAL_AUTH_SECRET } from "./internal-guard.js";
import { QueueConnection } from "./queue-connection.js";

export interface InfrastructureOptions extends Omit<ImageSettings, "IMAGE_HOST" | "IMAGE_PORT"> {
  queuePrefix?: string;
}

/** The connections that both processes share. */
@Global()
@Module({})
export class InfrastructureModule {
  static forRoot(options: InfrastructureOptions): DynamicModule {
    return {
      module: InfrastructureModule,
      providers: [
        {
          provide: Database,
          useFactory: () =>
            new Database(options.IMAGE_DATABASE_URL, options.IMAGE_DATABASE_POOL_SIZE),
        },
        {
          provide: LocalFileStorage,
          useValue: new LocalFileStorage(options.IMAGE_STORAGE_DIR, options.IMAGE_LINK_SECRET),
        },
        { provide: FileStorage, useExisting: LocalFileStorage },
        {
          provide: QueueConnection,
          useValue: new QueueConnection(options.REDIS_URL, options.queuePrefix),
        },
        { provide: INTERNAL_AUTH_SECRET, useValue: options.INTERNAL_AUTH_SECRET },
      ],
      exports: [Database, LocalFileStorage, FileStorage, QueueConnection, INTERNAL_AUTH_SECRET],
    };
  }
}
