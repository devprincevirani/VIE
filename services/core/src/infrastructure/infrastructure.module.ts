import { type DynamicModule, Global, Module } from "@nestjs/common";
import { Database } from "./database.js";
import { RedisConnection } from "./redis.js";

export interface InfrastructureOptions {
  databaseUrl: string;
  databasePoolSize: number;
  redisUrl: string;
}

/** The connections that every module of Core shares. */
@Global()
@Module({})
export class InfrastructureModule {
  static forRoot({
    databaseUrl,
    databasePoolSize,
    redisUrl,
  }: InfrastructureOptions): DynamicModule {
    return {
      module: InfrastructureModule,
      providers: [
        { provide: Database, useFactory: () => new Database(databaseUrl, databasePoolSize) },
        { provide: RedisConnection, useFactory: () => new RedisConnection(redisUrl) },
      ],
      exports: [Database, RedisConnection],
    };
  }
}
