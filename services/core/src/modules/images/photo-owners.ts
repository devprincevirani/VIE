import type { DatabaseTransaction } from "../../infrastructure/index.js";
import type { UserContext } from "../../request-context.js";

export async function saveOwner(
  tx: DatabaseTransaction,
  { organizationId, user }: UserContext,
  imageId: string,
): Promise<void> {
  await tx.photoOwner.create({ data: { organizationId, imageId, userId: user.id } });
}

/** False also for a photo from before the login, which has no owner. */
export async function isOwner(
  tx: DatabaseTransaction,
  { user }: UserContext,
  imageId: string,
): Promise<boolean> {
  return (await tx.photoOwner.count({ where: { imageId, userId: user.id } })) > 0;
}
