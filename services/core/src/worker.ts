import { Logger, ShutdownSignal } from "@nestjs/common";
import { loadSettingsOrExit } from "@vie/service-kit";
import { createWorker } from "./app.js";
import { coreSettingsSchema } from "./settings.js";

const worker = await createWorker(loadSettingsOrExit(coreSettingsSchema));
worker.enableShutdownHooks([ShutdownSignal.SIGTERM, ShutdownSignal.SIGINT], {
  useProcessExit: true,
});
new Logger("Core").log("The worker is running");
