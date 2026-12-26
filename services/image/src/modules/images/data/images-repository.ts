import { Injectable } from "@nestjs/common";
import type { ImageRejectedReason } from "@vie/contracts";
import type { Prisma } from "../../../generated/prisma/client.js";
import { Database, type Tx } from "../../../infrastructure/index.js";

export type ImageWithCopies = Prisma.ImageGetPayload<{ include: { derivatives: true } }>;

/** Every query needs a transaction of one organization, except findForgotten. */
@Injectable()
export class ImagesRepository {
  constructor(private readonly database: Database) {}

  create(tx: Tx, data: Prisma.ImageUncheckedCreateInput): Promise<ImageWithCopies> {
    return tx.image.create({ data, include: { derivatives: true } });
  }

  find(tx: Tx, id: string): Promise<ImageWithCopies | null> {
    return tx.image.findUnique({ where: { id }, include: { derivatives: true } });
  }

  findMany(tx: Tx, ids: string[]): Promise<ImageWithCopies[]> {
    return tx.image.findMany({ where: { id: { in: ids } }, include: { derivatives: true } });
  }

  /**
   * Tells whether the photo still waits for its upload. If so, nobody else can change that until
   * the transaction ends.
   */
  async lockWaitingForUpload(tx: Tx, id: string): Promise<boolean> {
    const rows = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM images WHERE id = ${id}::uuid AND status = 'waiting_for_upload' FOR UPDATE`;
    return rows.length > 0;
  }

  async startProcessing(tx: Tx, id: string, sizeBytes: number): Promise<void> {
    await tx.image.update({ where: { id }, data: { status: "processing", sizeBytes } });
  }

  /** Returns false if another job was faster. Then nothing changes. */
  async markReady(
    tx: Tx,
    id: string,
    data: { contentType: string; width: number; height: number; sha256: string },
    copies: Prisma.ImageDerivativeCreateManyInput[],
  ): Promise<boolean> {
    const { count } = await tx.image.updateMany({
      where: { id, status: "processing" },
      data: { ...data, status: "ready" },
    });
    if (count > 0) await tx.imageDerivative.createMany({ data: copies });
    return count > 0;
  }

  /** Returns false if another job was faster. Then nothing changes. */
  async markRejected(
    tx: Tx,
    id: string,
    rejectedReason: ImageRejectedReason,
    sha256: string,
  ): Promise<boolean> {
    const { count } = await tx.image.updateMany({
      where: { id, status: "processing" },
      data: { status: "rejected", rejectedReason, sha256 },
    });
    return count > 0;
  }

  /** Photos of every organization that have been processing for more than a minute. Only the IDs. */
  findForgotten(): Promise<{ id: string; organizationId: string }[]> {
    return this.database.client.$queryRaw`
      SELECT id, organization_id AS "organizationId" FROM images_to_process LIMIT 100`;
  }
}
