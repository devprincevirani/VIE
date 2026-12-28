import { Injectable } from "@nestjs/common";
import type { ImageRejectedReason } from "@vie/contracts";
import type { ImageStatus, Prisma } from "../../../generated/prisma/client.js";
import { Database, type Tx } from "../../../infrastructure/index.js";

export type ImageWithCopies = Prisma.ImageGetPayload<{ include: { derivatives: true } }>;

export interface ImageOwner {
  id: string;
  organizationId: string;
}

/** Every query needs a transaction of one organization, except findForgotten and findLeftOver. */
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
   * Tells whether the photo exists and has this status. If so, nobody else can change or delete it
   * until the transaction ends.
   */
  async lock(tx: Tx, id: string, status?: ImageStatus): Promise<boolean> {
    const rows = await tx.$queryRaw<{ status: ImageStatus }[]>`
      SELECT status FROM images WHERE id = ${id}::uuid FOR UPDATE`;
    return rows.some((row) => !status || row.status === status);
  }

  async startProcessing(tx: Tx, id: string, sizeBytes: number): Promise<void> {
    await tx.image.update({ where: { id }, data: { status: "processing", sizeBytes } });
  }

  async markReady(
    tx: Tx,
    id: string,
    data: { contentType: string; width: number; height: number; sha256: string },
    copies: Prisma.ImageDerivativeCreateManyInput[],
  ): Promise<void> {
    await tx.image.update({ where: { id }, data: { ...data, status: "ready" } });
    await tx.imageDerivative.createMany({ data: copies });
  }

  async markRejected(
    tx: Tx,
    id: string,
    rejectedReason: ImageRejectedReason,
    sha256: string,
  ): Promise<void> {
    await tx.image.update({
      where: { id },
      data: { status: "rejected", rejectedReason, sha256 },
    });
  }

  /** Also deletes the rows of its copies. */
  async delete(tx: Tx, id: string): Promise<void> {
    await tx.image.delete({ where: { id } });
  }

  /** Photos of every organization that have been processing for more than a minute. Only the IDs. */
  findForgotten(): Promise<ImageOwner[]> {
    return this.database.client.$queryRaw`
      SELECT id, organization_id AS "organizationId" FROM images_to_process LIMIT 100`;
  }

  /**
   * Photos of every organization that never got a file, or whose time to be kept is over. Only the
   * IDs.
   */
  findLeftOver(): Promise<ImageOwner[]> {
    return this.database.client.$queryRaw`
      SELECT id, organization_id AS "organizationId" FROM images_to_delete LIMIT 100`;
  }
}
