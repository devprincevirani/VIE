// Creates .env.local from .env.example. Never replaces a file that already exists.
import { constants, copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const source = fileURLToPath(new URL(".env.example", root));
const target = fileURLToPath(new URL(".env.local", root));

try {
  copyFileSync(source, target, constants.COPYFILE_EXCL);
  console.log("Created .env.local with local settings.");
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.log(".env.local already exists, so it was not changed.");
}
