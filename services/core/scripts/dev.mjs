// Starts the built service with local settings, for "pnpm dev".
// Do not use node's --env-file here. In watch mode Node then watches that file's whole folder,
// which is the entire project, and restarts Core after any change.
process.loadEnvFile(new URL("../../../.env.local", import.meta.url));
await import("../dist/main.js");
