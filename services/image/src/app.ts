import type { IncomingMessage } from "node:http";
import type { INestApplicationContext } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { setUpLogging, setUpWorkerLogging } from "@vie/observability";
import { createValidationPipe, ProblemFilter } from "@vie/service-kit";
import { AppModule, type AppOptions, WorkerModule } from "./app.module.js";

/** The HTTP process. */
export async function createApp(options: AppOptions): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.forRoot(options),
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest types its options as a class, but expects a plain object.
    { bufferLogs: true, bodyParser: false },
  );
  app.disable("x-powered-by");
  await setUpLogging(app);
  // An uploaded file must reach its controller unread, whatever content type the browser gives it.
  app.useBodyParser("json", {
    type: ({ url }: IncomingMessage) => url?.startsWith("/internal/") ?? false,
  });
  app.useGlobalFilters(new ProblemFilter());
  app.useGlobalPipes(createValidationPipe());
  return app;
}

/** The process that makes the copies and sends messages. It has no HTTP. */
export async function createWorker(options: AppOptions): Promise<INestApplicationContext> {
  const worker = await NestFactory.createApplicationContext(
    WorkerModule.forRoot(options),
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest types its options as a class, but expects a plain object.
    { bufferLogs: true },
  );
  setUpWorkerLogging(worker);
  return worker;
}
