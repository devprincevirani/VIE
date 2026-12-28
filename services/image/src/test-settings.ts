import { loadSettings } from "@vie/service-kit";
import { z } from "zod";

/** From .env.local. Tests never use the development database. */
export const testSettings = loadSettings(
  z.object({
    IMAGE_TEST_DATABASE_URL: z.url(),
    IMAGE_TEST_MIGRATION_DATABASE_URL: z.url(),
    REDIS_URL: z.url(),
  }),
  process.env,
);
