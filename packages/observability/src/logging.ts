import type { IncomingMessage, ServerResponse } from "node:http";
import type { DynamicModule, INestApplication, INestApplicationContext } from "@nestjs/common";
import { Logger, LoggerModule, PinoLogger } from "nestjs-pino";
import { type DestinationStream, type LevelWithSilent, stdTimeFunctions } from "pino";
import type { Options } from "pino-http";
import { redactLine } from "./redact.js";
import { assignRequestId } from "./request-id.js";

export interface LoggingOptions {
  /** Name of the service, added to every line. */
  service: string;
  level: LevelWithSilent;
  /** Where lines go. Standard output when left out. */
  destination?: DestinationStream | undefined;
}

export function createLoggingModule({
  service,
  level,
  destination,
}: LoggingOptions): DynamicModule {
  const options: Options = {
    level,
    base: { service },
    timestamp: stdTimeFunctions.isoTime,
    formatters: { level: (label) => ({ level: label }) },
    hooks: { streamWrite: redactLine },
  };
  return LoggerModule.forRoot({
    pinoHttp: destination ? [options, destination] : options,
    // setUpLogging handles requests instead, because Nest runs module middleware after it has read
    // the body. A request with a broken body would get no request ID and no log line.
    forRoutes: [],
  });
}

/** Call this right after creating the app, before anything else that handles requests. */
export async function setUpLogging(app: INestApplication): Promise<void> {
  app.useLogger(app.get(Logger));
  const logger = await app.resolve(PinoLogger);

  app.use((request: IncomingMessage, response: ServerResponse, next: () => void) => {
    const requestId = assignRequestId(request, response);
    logRequest(request, response, requestId);
    logger.runInContext(next, { bindings: { request_id: requestId } });
  });
}

/** The same for a process without HTTP. */
export function setUpWorkerLogging(app: INestApplicationContext): void {
  app.useLogger(app.get(Logger));
}

function logRequest(request: IncomingMessage, response: ServerResponse, requestId: string): void {
  // The query string can hold personal data or keys.
  const path = request.url?.split("?", 1)[0] ?? "";
  if (path.startsWith("/health/")) return;

  const startedAt = performance.now();
  response.once("close", () => {
    const fields = {
      request_id: requestId,
      method: request.method,
      path,
      status_code: response.statusCode,
      duration_ms: Math.round(performance.now() - startedAt),
    };
    if (!response.writableFinished) {
      PinoLogger.root.warn(fields, "Request closed before it was answered");
    } else if (response.statusCode >= 500) {
      PinoLogger.root.error(fields, "Request failed");
    } else {
      PinoLogger.root.info(fields, "Request answered");
    }
  });
}
