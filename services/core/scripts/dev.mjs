// Starts one of the built processes, "main" or "worker", with local settings, for "pnpm dev".
// Do not use node's --env-file here. In watch mode Node then watches that file's whole folder,
// which is the entire project, and restarts the service after any change.
process.loadEnvFile(new URL("../../../.env.local", import.meta.url));
await import(`../dist/${process.argv[2] ?? "main"}.js`);
