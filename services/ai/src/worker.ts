import { Logger, ShutdownSignal } from "@nestjs/common";
import { loadSettingsOrExit } from "@vie/service-kit";
import { createWorker } from "./app.js";
import { aiSettingsSchema } from "./settings.js";

const worker = await createWorker(loadSettingsOrExit(aiSettingsSchema));
worker.enableShutdownHooks([ShutdownSignal.SIGTERM, ShutdownSignal.SIGINT], {
  useProcessExit: true,
});
new Logger("AI worker").log("Waiting for work");
