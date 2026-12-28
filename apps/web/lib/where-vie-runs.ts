export interface Step {
  text: string;
  /** Shown after the text, ready to copy. */
  command?: string;
}

/** How to start and repair VIE, for the person who sees this page. */
interface Advice {
  start: Step;
  startDatabases: Step;
  restart: Step;
  messagesOf: (service: "core" | "web") => Step;
}

const IN_FOLDER = "In Terminal, go to the VIE folder and run";
const LOOK_FOR_ERROR = "If this stays, go to the VIE folder in Terminal and look for an error with";

/** `pnpm dev`, for people who change the code. */
const development: Advice = {
  start: { text: IN_FOLDER, command: "pnpm dev" },
  startDatabases: { text: IN_FOLDER, command: "pnpm infra:up" },
  restart: { text: "In Terminal, stop VIE with Control+C, then run", command: "pnpm dev" },
  messagesOf: (service) => ({
    text: `If this stays, look in Terminal for an error in the lines that start with [${service}].`,
  }),
};

const compose = "docker compose -f docker-compose.app.yml";
const composeStart: Step = { text: IN_FOLDER, command: `${compose} up --detach --wait` };

/** docker-compose.app.yml, for people who have the project folder. */
const docker: Advice = {
  start: composeStart,
  startDatabases: composeStart,
  restart: { text: IN_FOLDER, command: `${compose} restart` },
  messagesOf: (service) => ({ text: LOOK_FOR_ERROR, command: `${compose} logs ${service}` }),
};

const startFile: Step = {
  text: "In the VIE folder, run start.sh (Mac and Linux) or start.cmd (Windows) again.",
};

/** The shared version, for people who have only its start files. */
const shared: Advice = {
  start: startFile,
  startDatabases: startFile,
  restart: startFile,
  messagesOf: (service) => ({ text: LOOK_FOR_ERROR, command: `docker compose logs ${service}` }),
};

/** On render.com, for people who open VIE through the internet. */
const hosted: Advice = {
  start: {
    text: "Wait 2 minutes, then reload this page. VIE sleeps when nobody uses it, and has to start again.",
  },
  startDatabases: {
    text: "On render.com, look if the database and Key Value are running. A free database expires after 30 days.",
  },
  restart: { text: "On render.com, open the service of VIE and restart it." },
  messagesOf: () => ({
    text: "If this stays, look for an error in the logs of VIE on render.com.",
  }),
};

/**
 * Whether people open VIE through the internet, with a password. Next.js saves this value and the
 * two below in the pages when it builds them. Only `pnpm dev` does not build.
 */
export const IS_HOSTED = process.env.NEXT_PUBLIC_VIE_HOSTED === "1";

export const VIE: Advice = IS_HOSTED
  ? hosted
  : process.env.NEXT_PUBLIC_VIE_SHARED === "1"
    ? shared
    : process.env.NODE_ENV === "production"
      ? docker
      : development;
