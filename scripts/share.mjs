// Makes one file with everything another person needs to use VIE: share/vie-<amd64 or arm64>.tar.gz
//   pnpm docker:share                          for a computer like this one
//   pnpm docker:share --platform linux/arm64   for newer Macs
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

const root = join(import.meta.dirname, "..");
const templates = join(root, "infrastructure/docker/share");
const read = (program, args) => execFileSync(program, args, { cwd: root, encoding: "utf8" }).trim();
const run = (program, args) => execFileSync(program, args, { cwd: root, stdio: "inherit" });

const { values } = parseArgs({ options: { platform: { type: "string" } } });
const architecture =
  values.platform?.replace("linux/", "") ??
  read("docker", ["version", "--format", "{{.Server.Arch}}"]);
if (!["amd64", "arm64"].includes(architecture)) {
  throw new Error("Use --platform linux/amd64 or --platform linux/arm64.");
}
const version = new Date().toISOString().slice(0, 19).replace(/\D/g, "");

// The variables stay variables, so no setting or key of this computer gets into the file.
const compose = JSON.parse(
  read("docker", [
    ...["compose", "--file", "docker-compose.app.yml", "config"],
    ...["--no-interpolate", "--no-path-resolution", "--format", "json"],
  ]),
);

/** Builds one image, unless another service already needed the same one. Returns its name. */
const images = new Set();
function build(name, { context, dockerfile, target }, buildArgs = {}) {
  const image = `vie-shared/${name}:${architecture}`;
  if (images.has(image)) return image;
  images.add(image);
  console.log(`\nBuilding ${image}`);
  run("docker", [
    ...["build", "--platform", `linux/${architecture}`, "--tag", image, "--file", dockerfile],
    ...["--label", `vie.version=${version}`],
    // Otherwise the image also describes this computer and the address of the repository.
    ...["--provenance=false", "--sbom=false"],
    ...(target ? ["--target", target] : []),
    ...Object.entries(buildArgs).flatMap(([key, value]) => ["--build-arg", `${key}=${value}`]),
    context,
  ]);
  return image;
}

const { postgres, redis, "local-ai": localAi } = compose.services;
const others = { POSTGRES: postgres.image, REDIS: redis.image, LOCAL_AI: localAi.image };
for (const [name, service] of Object.entries(compose.services)) {
  if (service.build) {
    // The pages then explain how to start and repair the shared version.
    const buildArgs = name === "web" ? { NEXT_PUBLIC_VIE_SHARED: 1 } : {};
    service.image = build(service.image.replace("vie-app/", ""), service.build, buildArgs);
    delete service.build;
  } else {
    const target = name === "local-ai-model" ? "local-ai" : name;
    const dockerfile = "infrastructure/docker/share/others.Dockerfile";
    service.image = build(target, { context: ".", dockerfile, target }, others);
  }
  // The images are in the file. Never look for these names on the internet.
  service.pull_policy = "never";
  // Files of the repository. They are inside the images.
  service.volumes = service.volumes?.filter((volume) => volume.type !== "bind");
}
for (const key of Object.keys(compose)) if (key.startsWith("x-")) delete compose[key];
// Its own project and volumes, so it never touches the data of the repository's version.
compose.name = "vie-shared";
for (const item of Object.values({ ...compose.volumes, ...compose.networks })) delete item.name;

const composeFile = `${JSON.stringify(compose, null, 2)}\n`;
if (composeFile.includes(homedir()))
  throw new Error("The compose file has a path of this computer.");

const name = `vie-${architecture}`;
const folder = join(root, "share", name);
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
for (const file of ["README.txt", "THIRD-PARTY.txt", "licenses", "settings.txt"]) {
  cpSync(join(templates, file), join(folder, file), { recursive: true });
}
writeFileSync(join(folder, "compose.yaml"), composeFile);
const script = (file) =>
  readFileSync(join(templates, file), "utf8")
    .replaceAll("@ARCH@", architecture)
    .replaceAll("@VERSION@", version);
writeFileSync(join(folder, "start.sh"), script("start.sh"));
chmodSync(join(folder, "start.sh"), 0o755);
// Windows needs its own line endings here.
writeFileSync(join(folder, "start.cmd"), script("start.cmd").replaceAll("\n", "\r\n"));

console.log("\nSaving the images");
run("docker", ["save", "--output", join(folder, "images.tar"), ...images]);
// Without the name of the user of this computer.
const owner =
  process.platform === "linux"
    ? ["--owner=root:0", "--group=root:0"]
    : ["--uid=0", "--gid=0", "--uname=root", "--gname=root", "--no-xattrs", "--no-mac-metadata"];
const file = join(root, "share", `${name}.tar.gz`);
run("tar", ["-czf", file, ...owner, "-C", join(root, "share"), name]);
rmSync(folder, { recursive: true });
// Removes the images of the last time.
run("docker", ["image", "prune", "--force", "--filter", "label=vie.version"]);

console.log(`\nReady: ${file} (${Math.round(statSync(file).size / 1e6)} MB)`);
