import { Logger } from "@nestjs/common";
import { loadSettingsOrExit } from "@vie/service-kit";
import { Database, RedisConnection } from "../../infrastructure/index.js";
import { TEST_ORGANIZATION_ID } from "../../request-context.js";
import { coreSettingsSchema } from "../../settings.js";
import { PasswordAttempts } from "./password-attempts.js";
import { Passwords } from "./passwords.js";
import { resetPassword } from "./reset-password.js";
import { Sessions } from "./sessions.js";
import { Stopped, Terminal } from "./terminal.js";

// "pnpm --filter @vie/core reset-password" starts this file. In Docker, node can start it directly.
const settings = loadSettingsOrExit(
  coreSettingsSchema
    .pick({ CORE_DATABASE_URL: true, REDIS_URL: true })
    .partial({ REDIS_URL: true }),
);
// This talks to a person, in plain words.
Logger.overrideLogger(false);

const terminal = new Terminal(process.stdin, process.stdout);
const database = new Database(settings.CORE_DATABASE_URL, 1);
// Nothing listens on port 1, and this only needs Redis to end a wait of 15 minutes.
const redis = new RedisConnection(settings.REDIS_URL ?? "redis://127.0.0.1:1");
const { hostname, pathname } = new URL(settings.CORE_DATABASE_URL);
const databaseName = `the database ${pathname.slice(1)} on ${hostname}`;

if (terminal.open()) {
  try {
    terminal.say(`This gives a person a new password, in ${databaseName}. Ctrl+C stops it.`);
    await redis.onModuleInit();
    await resetPassword({
      terminal,
      database,
      sessions: new Sessions(database),
      passwords: new Passwords(),
      attempts: new PasswordAttempts(redis, { prefix: "vie" }),
      organizationId: TEST_ORGANIZATION_ID,
    });
  } catch (error) {
    if (error instanceof Stopped) {
      terminal.say("Stopped. Nothing is changed.");
    } else {
      // Never the error itself, because a stack trace helps nobody here.
      terminal.say(
        `This did not work. Check that VIE is running, because this needs ${databaseName}.`,
      );
      process.exitCode = 1;
    }
  } finally {
    terminal.close();
  }
} else {
  process.exitCode = 1;
  console.error(
    "Start this command yourself in a Terminal window, because it asks for a password.",
  );
}
redis.onApplicationShutdown();
await database.onApplicationShutdown();
