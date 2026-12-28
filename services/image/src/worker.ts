import { Logger, ShutdownSignal } from "@nestjs/common";
import { loadSettingsOrExit } from "@vie/service-kit";
import { createWorker } from "./app.js";
import { imageSettingsSchema } from "./settings.js";

const worker = await createWorker(loadSettingsOrExit(imageSettingsSchema));
worker.enableShutdownHooks([ShutdownSignal.SIGTERM, ShutdownSignal.SIGINT], {
  useProcessExit: true,
});
new Logger("ImageWorker").log("Started");
