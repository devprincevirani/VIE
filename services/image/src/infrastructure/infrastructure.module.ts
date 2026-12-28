import { type DynamicModule, Global, Module } from "@nestjs/common";
import type { ImageSettings } from "../settings.js";
import { DatabaseFileStorage, FileStorage, LocalFileStorage } from "../storage/index.js";
import { Database } from "./database.js";
import { INTERNAL_AUTH_SECRET } from "./internal-guard.js";
import { QueueConnection } from "./queue-connection.js";

export interface InfrastructureOptions extends Omit<ImageSettings, "IMAGE_HOST" | "IMAGE_PORT"> {
  queuePrefix?: string;
}

function createStorage(options: InfrastructureOptions): FileStorage {
  if (options.IMAGE_STORAGE === "database") {
    const database = new Database(options.IMAGE_DATABASE_URL, options.IMAGE_DATABASE_POOL_SIZE);
    return new DatabaseFileStorage(database, options.IMAGE_LINK_SECRET);
  }
  if (!options.IMAGE_STORAGE_DIR) throw new Error("IMAGE_STORAGE_DIR is missing");
  return new LocalFileStorage(options.IMAGE_STORAGE_DIR, options.IMAGE_LINK_SECRET);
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
        { provide: FileStorage, useFactory: () => createStorage(options) },
        {
          provide: QueueConnection,
          useValue: new QueueConnection(options.REDIS_URL, options.queuePrefix),
        },
        { provide: INTERNAL_AUTH_SECRET, useValue: options.INTERNAL_AUTH_SECRET },
      ],
      exports: [Database, FileStorage, QueueConnection, INTERNAL_AUTH_SECRET],
    };
  }
}
