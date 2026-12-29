import type { AiChoice, Analysis, AnalysisStatus } from "@vie/contracts";
import type { Prisma } from "../../../generated/prisma/client.js";
import type { DatabaseTransaction } from "../../../infrastructure/index.js";
import type { UserContext } from "../../../request-context.js";
import { statusesBefore } from "../rules/status.js";

const withImages = {
  images: { select: { imageId: true }, orderBy: { position: "asc" } },
} satisfies Prisma.AnalysisInclude;
export type AnalysisRow = Prisma.AnalysisGetPayload<{ include: typeof withImages }>;

/** Everyone sees their own analyses. An admin sees all, also those from before the login. */
const visibleTo = ({ user }: UserContext): Prisma.AnalysisWhereInput =>
  user.role === "admin" ? {} : { createdBy: user.id };

export async function createAnalysis(
  tx: DatabaseTransaction,
  analysis: {
    organizationId: string;
    profileVersionId: string;
    aiModelId: string;
    ai: AiChoice;
    aiName: string;
    /** null only for an analysis from before the login. */
    createdBy: string | null;
    imageId: string;
  },
): Promise<string> {
  const { imageId, ...data } = analysis;
  const { id } = await tx.analysis.create({
    // Only the web app creates analyses until M5 adds API keys.
    data: { ...data, source: "web" },
  });
  await tx.analysisImage.create({
    data: { organizationId: data.organizationId, analysisId: id, imageId, position: 0 },
  });
  return id;
}

/** null when this person has no such analysis. */
export function findAnalysis(
  tx: DatabaseTransaction,
  context: UserContext,
  id: string,
): Promise<AnalysisRow | null> {
  return tx.analysis.findFirst({
    where: { ...visibleTo(context), id },
    include: withImages,
  });
}

/** For work that no person waits for. */
export function getAnalysis(tx: DatabaseTransaction, id: string): Promise<AnalysisRow> {
  return tx.analysis.findUniqueOrThrow({ where: { id }, include: withImages });
}

/** Newest first, because an ID holds its time. */
export function listAnalyses(
  tx: DatabaseTransaction,
  context: UserContext,
  before: string | undefined,
  count: number,
) {
  return tx.analysis.findMany({
    where: { ...visibleTo(context), ...(before && { id: { lt: before } }) },
    orderBy: { id: "desc" },
    take: count,
    include: { ...withImages, _count: { select: { objects: true } } },
  });
}

/** False when the analysis was already changed, so only one of two processes gets true. */
export async function changeStatus(
  tx: DatabaseTransaction,
  id: string,
  status: AnalysisStatus,
  changes: Prisma.AnalysisUpdateManyMutationInput,
): Promise<boolean> {
  const { count } = await tx.analysis.updateMany({
    where: { id, status: { in: statusesBefore(status) } },
    data: { ...changes, status },
  });
  return count > 0;
}

export function findQueuedForImage(
  tx: DatabaseTransaction,
  imageId: string,
): Promise<AnalysisRow[]> {
  return tx.analysis.findMany({
    where: { status: "queued", images: { some: { imageId } } },
    // Always in the same order, so two processes never wait for each other.
    orderBy: { id: "asc" },
    include: withImages,
  });
}

export async function findAwaitedImageIds(
  tx: DatabaseTransaction,
  createdBefore: Date,
): Promise<string[]> {
  const images = await tx.analysisImage.findMany({
    where: { analysis: { status: "queued", createdAt: { lt: createdBefore } } },
    distinct: ["imageId"],
    select: { imageId: true },
  });
  return images.map(({ imageId }) => imageId);
}

export async function findQueuedIds(
  tx: DatabaseTransaction,
  createdBefore: Date,
): Promise<string[]> {
  const analyses = await tx.analysis.findMany({
    where: { status: "queued", createdAt: { lt: createdBefore } },
    select: { id: true },
  });
  return analyses.map(({ id }) => id);
}

/** Saves the public answer, and its objects as rows. */
export async function saveResult(
  tx: DatabaseTransaction,
  organizationId: string,
  result: Analysis,
): Promise<void> {
  await tx.analysisResult.create({
    data: {
      organizationId,
      analysisId: result.id,
      contractVersion: result.contract_version,
      result: result as Prisma.InputJsonObject,
      schemaValid: result.validation.schema_valid,
      ruleViolations: result.validation.rule_violations,
    },
  });
  await tx.detectedObject.createMany({
    data: result.images.flatMap((image) =>
      image.objects.map(({ id, label, attributes, box, confidence, execution_id }) => ({
        id,
        organizationId,
        analysisId: result.id,
        imageId: image.id,
        label,
        attributes,
        boxX: box.x,
        boxY: box.y,
        boxWidth: box.width,
        boxHeight: box.height,
        confidence,
        executionId: execution_id,
      })),
    ),
  });
}

/**
 * Without ai_name and profile, because old results have no ai_name and no name of the profile, and
 * that name can change. The keys in "data" are in any order.
 */
export async function findResult(
  tx: DatabaseTransaction,
  analysisId: string,
): Promise<Omit<Analysis, "ai_name" | "profile"> | undefined> {
  const saved = await tx.analysisResult.findUnique({ where: { analysisId } });
  // saveResult is the only code that writes this column.
  return saved?.result as Analysis | undefined;
}
