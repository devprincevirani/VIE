import { Logger, ShutdownSignal } from "@nestjs/common";
import { loadSettingsOrExit } from "@vie/service-kit";
import { createApp } from "./app.js";
import { coreSettingsSchema } from "./settings.js";

const { CORE_HOST, CORE_PORT, ...settings } = loadSettingsOrExit(coreSettingsSchema);

const app = await createApp(settings);
app.enableShutdownHooks([ShutdownSignal.SIGTERM, ShutdownSignal.SIGINT], { useProcessExit: true });
await app.listen(CORE_PORT, CORE_HOST);
new Logger("Core").log(`Listening on http://${CORE_HOST}:${CORE_PORT}`);
