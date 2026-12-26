import { z } from "zod";

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const MAX_IMAGE_PIXELS = 50_000_000;
/** A photo that is very long and thin takes far more memory than its pixels. */
export const MAX_IMAGE_SIDE = 30_000;

export const imageStatusSchema = z.enum(["waiting_for_upload", "processing", "ready", "rejected"]);
export type ImageStatus = z.infer<typeof imageStatusSchema>;

export const imageRejectedReasonSchema = z.enum([
  "unsupported_format",
  "too_large",
  "too_many_pixels",
  "damaged",
]);
export type ImageRejectedReason = z.infer<typeof imageRejectedReasonSchema>;

/** A link that works for a few minutes. It starts with "/files/", on the address of the web app. */
const fileLink = z.string().startsWith("/files/");

export const imageSchema = z.object({
  id: z.uuid(),
  status: imageStatusSchema,
  file_name: z.string(),
  /** Size of the upright photo. null until it is ready. */
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  rejected_reason: imageRejectedReasonSchema.nullable(),
  display_url: fileLink.nullable(),
  thumbnail_url: fileLink.nullable(),
  created_at: z.iso.datetime(),
});
export type Image = z.infer<typeof imageSchema>;

/** Body of POST /api/v1/images. */
export const createImageRequestSchema = z.object({
  file_name: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .regex(/^\P{Cc}*$/u, "A file name cannot have control characters."),
  size_bytes: z.number().int().positive().max(MAX_IMAGE_BYTES),
});
export type CreateImageRequest = z.infer<typeof createImageRequestSchema>;

/** Send the file to this link, then call POST /api/v1/images/:id/complete. */
export const uploadTargetSchema = z.object({
  url: fileLink,
  method: z.literal("PUT"),
  headers: z.record(z.string(), z.string()),
  expires_at: z.iso.datetime(),
});
export type UploadTarget = z.infer<typeof uploadTargetSchema>;

export const createImageResponseSchema = z.object({
  image: imageSchema,
  upload: uploadTargetSchema,
});
export type CreateImageResponse = z.infer<typeof createImageResponseSchema>;
