import { Logger, ShutdownSignal } from "@nestjs/common";
import { loadSettingsOrExit } from "@vie/service-kit";
import { createApp } from "./app.js";
import { imageSettingsSchema } from "./settings.js";

const { IMAGE_HOST, IMAGE_PORT, ...settings } = loadSettingsOrExit(imageSettingsSchema);

const app = await createApp(settings);
app.enableShutdownHooks([ShutdownSignal.SIGTERM, ShutdownSignal.SIGINT], { useProcessExit: true });
await app.listen(IMAGE_PORT, IMAGE_HOST);
new Logger("Image").log(`Listening on http://${IMAGE_HOST}:${IMAGE_PORT}`);
