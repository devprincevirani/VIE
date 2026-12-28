export const COPY_KINDS = ["model", "display", "thumbnail"] as const;
type CopyKind = (typeof COPY_KINDS)[number];

export const originalKey = (organizationId: string, imageId: string): string =>
  `originals/${organizationId}/${imageId}`;

export const copyKey = (organizationId: string, imageId: string, kind: CopyKind): string =>
  `copies/${organizationId}/${imageId}/${kind}.jpg`;

/** Tells whose photo an upload link is for. Returns null for any other file. */
export function readOriginalKey(key: string): { organizationId: string; imageId: string } | null {
  const [folder, organizationId, imageId, ...rest] = key.split("/");
  if (folder !== "originals" || !organizationId || !imageId || rest.length > 0) return null;
  return { organizationId, imageId };
}
