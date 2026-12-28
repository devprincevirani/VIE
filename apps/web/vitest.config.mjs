import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    name: "web",
    environment: "jsdom",
    include: ["{app,features,kit,lib,ui}/**/*.test.{ts,tsx}", "proxy.test.ts"],
  },
});
