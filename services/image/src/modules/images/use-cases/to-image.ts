import type { Image } from "@vie/contracts";
import type { FileStorage } from "../../../storage/index.js";
import type { ImageWithCopies } from "../data/images-repository.js";
import { viewLinkSeconds } from "../rules/link-times.js";

/** The photo as other services and the browser see it, with new links to its copies. */
export function toImage(image: ImageWithCopies, storage: FileStorage): Image {
  const linkTo = (kind: "display" | "thumbnail"): string | null => {
    const copy = image.derivatives.find((derivative) => derivative.kind === kind);
    return copy
      ? storage.createDownloadUrl({ key: copy.storageKey, expiresInSeconds: viewLinkSeconds() })
      : null;
  };
  return {
    id: image.id,
    status: image.status,
    file_name: image.originalName,
    width: image.width,
    height: image.height,
    rejected_reason: image.rejectedReason,
    display_url: linkTo("display"),
    thumbnail_url: linkTo("thumbnail"),
    created_at: image.createdAt.toISOString(),
  };
}
