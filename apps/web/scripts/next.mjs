// Runs Next.js with the web app's own settings, WEB_PORT and CORE_URL.
// They come from the environment first, then from .env.local in the repository root.
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const file = new URL("../../../.env.local", import.meta.url);
const saved = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};

const coreUrl = process.env.CORE_URL ?? saved.CORE_URL;
if (coreUrl) process.env.CORE_URL = coreUrl;
process.env.PORT = process.env.WEB_PORT ?? saved.WEB_PORT ?? "3001";
process.env.NEXT_TELEMETRY_DISABLED ??= "1";

await import("next/dist/bin/next");
