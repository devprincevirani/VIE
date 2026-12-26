import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { setUpLogging } from "@vie/observability";
import { createValidationPipe, ProblemFilter } from "@vie/service-kit";
import { AppModule, type AppOptions } from "./app.module.js";
import { setUpDocs } from "./docs.js";

export async function createApp(options: AppOptions): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.forRoot(options),
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest types its options as a class, but expects a plain object.
    { bufferLogs: true },
  );
  app.disable("x-powered-by");
  await setUpLogging(app);
  app.useGlobalFilters(new ProblemFilter());
  app.useGlobalPipes(createValidationPipe());
  setUpDocs(app);
  return app;
}
