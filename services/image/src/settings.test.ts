import { loadSettings } from "@vie/service-kit";
import { expect, it } from "vitest";
import { imageSettingsSchema } from "./settings.js";

const secret = "x".repeat(32);
const env = {
  IMAGE_DATABASE_URL: "postgresql://user@127.0.0.1/image",
  REDIS_URL: "redis://127.0.0.1",
  IMAGE_LINK_SECRET: secret,
  INTERNAL_AUTH_SECRET: secret,
};
const load = (more: NodeJS.ProcessEnv) => loadSettings(imageSettingsSchema, { ...env, ...more });

it("saves photos on disk, unless the settings say something else", () => {
  expect(load({ IMAGE_STORAGE_DIR: "/photos" })).toMatchObject({
    IMAGE_STORAGE: "disk",
    IMAGE_STORAGE_DIR: "/photos",
  });
  expect(load({ IMAGE_STORAGE: "database" }).IMAGE_STORAGE).toBe("database");
});

it.each([
  ["no folder", {}, "- IMAGE_STORAGE_DIR is missing"],
  ["no folder for disk", { IMAGE_STORAGE: "disk" }, "- IMAGE_STORAGE_DIR is missing"],
  ["an unknown storage", { IMAGE_STORAGE: "cloud" }, "- IMAGE_STORAGE is not valid"],
])("refuses %s", (_name, more, problem) => {
  expect(() => load(more)).toThrow(problem);
});

it("says everything that is missing at once", () => {
  expect(() => load({ REDIS_URL: "" })).toThrow(
    /REDIS_URL is missing[^]*IMAGE_STORAGE_DIR is missing/,
  );
});
