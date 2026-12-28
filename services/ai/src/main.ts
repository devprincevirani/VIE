import { Logger, ShutdownSignal } from "@nestjs/common";
import { loadSettingsOrExit } from "@vie/service-kit";
import { createApp } from "./app.js";
import { aiSettingsSchema } from "./settings.js";

const { AI_HOST, AI_PORT, ...settings } = loadSettingsOrExit(aiSettingsSchema);

const app = await createApp(settings);
app.enableShutdownHooks([ShutdownSignal.SIGTERM, ShutdownSignal.SIGINT], { useProcessExit: true });
await app.listen(AI_PORT, AI_HOST);
new Logger("AI").log(`Listening on http://${AI_HOST}:${AI_PORT}`);
