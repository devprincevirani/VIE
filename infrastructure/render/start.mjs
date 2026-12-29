// The whole of VIE in one container, for the free plan of Render. Its programs run as one, because
// separate ones need more memory than that plan gives. More: docs/deployment/RENDER.md
import { execFileSync, spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { readdirSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

const root = new URL("../../", import.meta.url).pathname;
const SERVICES = ["core", "image", "ai"];
/** For every program together. The free database allows 100. */
const CONNECTIONS_PER_POOL = 4;
/** Then the pages open anyway, and the page "Status" says what is wrong. */
const WARM_UP_LIMIT_MS = 120_000;

function read(name) {
  const value = process.env[name];
  if (value) return value;
  console.error(`${name} is missing.`);
  process.exit(1);
}

const databaseUrl = new URL(read("VIE_DATABASE_URL"));
const redisUrl = read("REDIS_URL");
const mainSecret = read("VIE_SECRET");
const password = read("VIE_PASSWORD");
const publicHost = read("RENDER_EXTERNAL_HOSTNAME");
const port = process.env.PORT ?? "10000";
if (password.length < 16) {
  console.error(
    "VIE_PASSWORD needs 16 characters or more, because a stranger can try to guess it.",
  );
  process.exit(1);
}

/** One secret of Render gives all the others. They differ, and stay the same at every start. */
const secretFor = (use) => createHmac("sha256", mainSecret).update(use).digest("base64url");

function urlFor(service, user) {
  const url = new URL(databaseUrl);
  url.username = `vie_${service}_${user}`;
  url.password = secretFor(`database ${service} ${user}`);
  url.pathname = `/vie_${service}`;
  return url.href;
}

/** Compares the number of migrations. Starting Prisma to ask the same takes almost a minute. */
function isUpToDate(service) {
  const folder = `${root}setup/services/${service}/prisma/migrations`;
  const wanted = readdirSync(folder, { withFileTypes: true }).filter((each) => each.isDirectory());
  const question = "SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL";
  try {
    const args = ["--no-psqlrc", "--tuples-only", "--no-align", "--command", question];
    const env = { ...process.env, PGCONNECT_TIMEOUT: "20" };
    const answer = execFileSync("psql", [...args, urlFor(service, "owner")], {
      env,
      stdio: ["ignore", "pipe", "ignore"],
    });
    return Number(answer) === wanted.length;
  } catch {
    // The first start, or a new database.
    return false;
  }
}

function prepareDatabases() {
  const passwords = SERVICES.flatMap((service) =>
    ["owner", "app"].map((user) => [
      `VIE_${service.toUpperCase()}_${user.toUpperCase()}_PASSWORD`,
      secretFor(`database ${service} ${user}`),
    ]),
  );
  const run = (file, args, cwd, env) =>
    execFileSync(file, args, { cwd, stdio: "inherit", env: { ...process.env, ...env } });
  run("infrastructure/docker/postgres/create-databases.sh", [], root, {
    PGHOST: databaseUrl.hostname,
    PGPORT: databaseUrl.port || "5432",
    PGDATABASE: databaseUrl.pathname.slice(1),
    PGPASSWORD: decodeURIComponent(databaseUrl.password),
    POSTGRES_USER: decodeURIComponent(databaseUrl.username),
    VIE_ONLY_LIVE_DATABASES: "1",
    ...Object.fromEntries(passwords),
  });
  for (const service of SERVICES) {
    run("node_modules/.bin/prisma", ["migrate", "deploy"], `${root}setup/services/${service}`, {
      [`${service.toUpperCase()}_MIGRATION_DATABASE_URL`]: urlFor(service, "owner"),
    });
  }
}

if (!SERVICES.every(isUpToDate)) {
  console.log("Preparing the databases");
  prepareDatabases();
}

const common = {
  LOG_LEVEL: process.env.LOG_LEVEL,
  REDIS_URL: redisUrl,
  INTERNAL_AUTH_SECRET: secretFor("internal calls"),
};
const imageUrl = "http://127.0.0.1:4001";
const aiUrl = "http://127.0.0.1:4002";
/** In the order of starting. Core asks the other two. */
const settings = {
  image: {
    ...common,
    IMAGE_DATABASE_URL: urlFor("image", "app"),
    IMAGE_DATABASE_POOL_SIZE: CONNECTIONS_PER_POOL,
    IMAGE_STORAGE: "database",
    IMAGE_LINK_SECRET: secretFor("photo links"),
  },
  // Without LOCAL_AI_URL, there is no local AI.
  ai: {
    ...common,
    AI_DATABASE_URL: urlFor("ai", "app"),
    AI_DATABASE_POOL_SIZE: CONNECTIONS_PER_POOL,
    AI_KEYS_SECRET: secretFor("keys of AI platforms"),
    IMAGE_URL: imageUrl,
  },
  core: {
    ...common,
    CORE_DATABASE_URL: urlFor("core", "app"),
    CORE_DATABASE_POOL_SIZE: CONNECTIONS_PER_POOL,
    CORE_PUBLIC_HOST: publicHost,
    // Only for making the account of the admin. After that, everyone has their own password.
    CORE_SETUP_PASSWORD: password,
    IMAGE_URL: imageUrl,
    AI_URL: aiUrl,
  },
};
// A tenth of a processor core is slow. The web app waits 15 seconds for an answer.
process.env.TIME_LIMIT_FACTOR = "4";
// Nothing below needs them, and the web app gets a copy of the rest.
for (const name of ["VIE_DATABASE_URL", "VIE_SECRET", "REDIS_URL", "VIE_PASSWORD"]) {
  delete process.env[name];
}

const { loadSettingsOrExit } = await import("../../packages/service-kit/dist/index.js");
// Together, all programs would write the name of the first one in every line.
const logDestination = {
  write: (line) => process.stdout.write(line.replace(/"service":"\w+"/, '"service":"vie"')),
};

const running = [];
for (const [service, values] of Object.entries(settings)) {
  const name = service.toUpperCase();
  const { createApp, createWorker } = await import(`../../services/${service}/dist/app.js`);
  const schemas = await import(`../../services/${service}/dist/settings.js`);
  const loaded = loadSettingsOrExit(schemas[`${service}SettingsSchema`], values);
  const { [`${name}_PORT`]: servicePort, [`${name}_HOST`]: host, ...options } = loaded;
  const app = await createApp({ ...options, logDestination });
  await app.listen(servicePort, host);
  // Only the callers inside this program close unused connections. If both sides do, a slow processor
  // can close one just when it is used again, and the page shows an error.
  app.getHttpServer().keepAliveTimeout = 0;
  running.push(app, await createWorker({ ...options, logDestination }));
}

/**
 * Right after the start, a small processor is so busy that every question takes too long. So VIE asks
 * itself first, until all its parts answer.
 */
async function warmUp() {
  const giveUpAt = Date.now() + WARM_UP_LIMIT_MS;
  while (Date.now() < giveUpAt) {
    const answer = await fetch("http://127.0.0.1:4000/api/v1/status").catch(() => null);
    const { status } = answer?.ok ? await answer.json() : {};
    if (status === "working") return;
    await delay(1_000);
  }
  console.error("Some parts of VIE do not answer yet.");
}
await warmUp();

// Last, so nobody sees a page before VIE can answer. Only this program listens to the internet.
const web = spawn(process.execPath, ["apps/web/server.js"], {
  cwd: `${root}web`,
  stdio: "inherit",
  env: { ...process.env, PORT: port, HOSTNAME: "0.0.0.0" },
});
console.log(`Opening VIE at https://${publicHost}`);

let isStopping = false;
/** Lets running work finish. Work that does not is done again after the next start. */
async function stop(exitCode) {
  if (isStopping) return;
  isStopping = true;
  web.kill("SIGTERM");
  await Promise.allSettled(running.map((each) => each.close()));
  process.exit(exitCode);
}
web.once("exit", (code) => {
  if (!isStopping) console.error(`The web app stopped with code ${code}.`);
  void stop(1);
});
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => void stop(0));
