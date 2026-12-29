import type { IncomingMessage, ServerResponse } from "node:http";
import type { INestApplicationContext } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { setUpLogging, setUpWorkerLogging } from "@vie/observability";
import { createValidationPipe, ProblemFilter } from "@vie/service-kit";
import { AppModule, type AppOptions } from "./app.module.js";
import { setUpDocs } from "./docs.js";
import { KnownAddressGuard } from "./known-address.guard.js";
import { SignInGuard } from "./modules/accounts/index.js";
import { WorkerModule, type WorkerOptions } from "./worker.module.js";

export async function createApp(options: AppOptions): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.forRoot(options),
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest types its options as a class, but expects a plain object.
    { bufferLogs: true },
  );
  app.disable("x-powered-by");
  await setUpLogging(app);
  // The web app cannot add these to answers that it passes on.
  app.use((_request: IncomingMessage, response: ServerResponse, next: () => void) => {
    response.setHeader("x-content-type-options", "nosniff");
    response.setHeader("x-frame-options", "DENY");
    next();
  });
  app.useGlobalFilters(new ProblemFilter());
  app.useGlobalPipes(createValidationPipe());
  // Together they guard every address, in this order.
  app.useGlobalGuards(new KnownAddressGuard(options.CORE_PUBLIC_HOST), app.get(SignInGuard));
  // On the internet, only people who are logged in may learn something from Core.
  if (options.CORE_PUBLIC_HOST === undefined) setUpDocs(app);
  return app;
}

export async function createWorker(options: WorkerOptions): Promise<INestApplicationContext> {
  const worker = await NestFactory.createApplicationContext(
    WorkerModule.forRoot(options),
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- The same as above.
    { bufferLogs: true },
  );
  setUpWorkerLogging(worker);
  return worker;
}
