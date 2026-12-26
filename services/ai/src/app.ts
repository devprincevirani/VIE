import type { INestApplicationContext } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { setUpLogging, setUpWorkerLogging } from "@vie/observability";
import { createValidationPipe, ProblemFilter } from "@vie/service-kit";
import { AppModule } from "./app.module.js";
import type { AiOptions } from "./infrastructure/index.js";
import { WorkerModule } from "./worker.module.js";

/** Answers requests from other services. */
export async function createApp(options: AiOptions): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.forRoot(options),
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest types its options as a class, but expects a plain object.
    { bufferLogs: true },
  );
  app.disable("x-powered-by");
  await setUpLogging(app);
  app.useGlobalFilters(new ProblemFilter());
  app.useGlobalPipes(createValidationPipe());
  return app;
}

/** Runs the models. */
export async function createWorker(options: AiOptions): Promise<INestApplicationContext> {
  const worker = await NestFactory.createApplicationContext(
    WorkerModule.forRoot(options),
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Same as above.
    { bufferLogs: true },
  );
  setUpWorkerLogging(worker);
  return worker;
}
