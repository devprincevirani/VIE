// Gives a person a new password, for an admin who forgot theirs. It loads the settings like dev.mjs,
// unless the address of the database is already there, for example for another VIE.
import { existsSync } from "node:fs";

const command = new URL("../dist/modules/accounts/reset-password-command.js", import.meta.url);
if (!existsSync(command)) {
  console.error('VIE is not built yet. Run "pnpm build:packages" first.');
  process.exit(1);
}
const settings = new URL("../../../.env.local", import.meta.url);
if (!process.env.CORE_DATABASE_URL && existsSync(settings)) process.loadEnvFile(settings);
await import(command.href);
