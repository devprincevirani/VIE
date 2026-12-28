import { z } from "zod";
import { aiModelSchema } from "./ai-models.js";

export const serviceNameSchema = z.enum(["core", "image", "ai"]);
export type ServiceName = z.infer<typeof serviceNameSchema>;

/** Header of every call between services. Its value is a signed token that lasts 60 seconds. */
export const INTERNAL_TOKEN_HEADER = "x-internal-token";

/** Body of POST image:/internal/v1/images/links. */
export const modelCopyLinksRequestSchema = z.object({
  image_ids: z.array(z.uuid()).min(1).max(20),
});
export type ModelCopyLinksRequest = z.infer<typeof modelCopyLinksRequestSchema>;

/** Links to the copies that a model may see: upright, resized and without hidden details. */
export const modelCopyLinksResponseSchema = z.object({
  links: z.array(
    z.object({
      image_id: z.uuid(),
      /** Starts with "/files/", on the address of the Image service. */
      url: z.string().startsWith("/files/"),
      content_type: z.literal("image/jpeg"),
      width: z.number().int().positive(),
      height: z.number().int().positive(),
    }),
  ),
});
export type ModelCopyLinksResponse = z.infer<typeof modelCopyLinksResponseSchema>;

/** Answer of GET ai:/internal/v1/local-ai. Needs no database. */
export const localAiResponseSchema = aiModelSchema
  .pick({ available: true, unavailable_reason: true })
  .extend({
    /** False on a server without a local AI. Then nothing is wrong, but "available" is false too. */
    used: z.boolean(),
  });
export type LocalAiResponse = z.infer<typeof localAiResponseSchema>;
