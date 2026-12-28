// Creates .env.local from .env.example, or adds the settings that are missing in it.
// Never changes a setting that is already there.
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";

const root = new URL("../", import.meta.url);
const target = new URL(".env.local", root);
const example = readFileSync(new URL(".env.example", root), "utf8").replaceAll("<random>", () =>
  randomBytes(32).toString("base64url"),
);

if (!existsSync(target)) {
  writeFileSync(target, example, { mode: 0o600 });
  console.log("Created .env.local with local settings.");
} else {
  const saved = readFileSync(target, "utf8");
  const existing = parseEnv(saved);
  const missing = example.split("\n").filter((line) => {
    const name = /^([A-Z0-9_]+)=/.exec(line)?.[1];
    return name && !(name in existing);
  });
  if (missing.length === 0) {
    console.log(".env.local already has every setting, so it was not changed.");
  } else {
    appendFileSync(target, `${saved.endsWith("\n") ? "" : "\n"}\n${missing.join("\n")}\n`);
    console.log(`Added ${missing.length} missing settings to .env.local.`);
  }
}
