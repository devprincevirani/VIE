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
  addKey: string;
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
  addKey: "Add GEMINI_API_KEY to .env.local and restart VIE.",
};

const compose = "docker compose -f docker-compose.app.yml";
const composeStart: Step = { text: IN_FOLDER, command: `${compose} up --detach --wait` };

/** docker-compose.app.yml, for people who have the project folder. */
const docker: Advice = {
  start: composeStart,
  startDatabases: composeStart,
  restart: { text: IN_FOLDER, command: `${compose} restart` },
  messagesOf: (service) => ({ text: LOOK_FOR_ERROR, command: `${compose} logs ${service}` }),
  addKey: `Add GEMINI_API_KEY to the file .env in the VIE folder, then run ${compose} up --detach --wait`,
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
  addKey:
    "Add GEMINI_API_KEY to the file settings.txt in the VIE folder, then run start.sh (Mac and Linux) or start.cmd (Windows) again.",
};

/** Next.js saves both values in the pages when it builds them. Only `pnpm dev` does not build. */
export const VIE: Advice =
  process.env.NEXT_PUBLIC_VIE_SHARED === "1"
    ? shared
    : process.env.NODE_ENV === "production"
      ? docker
      : development;
