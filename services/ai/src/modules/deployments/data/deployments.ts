import type { ModelDeployment, PrismaClient } from "../../../generated/prisma/client.js";
import type { DatabaseTransaction } from "../../../infrastructure/index.js";
import { FIRST_MODEL, LOCAL, LOCAL_MODELS, type Platform } from "../platforms.js";

/** Any number, as long as nothing else in this database uses it. */
const LOCK = 7_270_001;
/** Longer than a step can wait. */
const DAY_MS = 24 * 3_600_000;

/** Every change waits for the one before it, so there is never more than one active AI. */
export async function lockDeployments(tx: DatabaseTransaction): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK})`;
}

/** The IDs of the platforms that VIE offers now. A row of another one can be from an earlier setup. */
type Offered = readonly string[];
const isOffered = (offered: Offered) => ({ platform: { in: [...offered] } });

/** The local AIs first, then the oldest first. */
export async function listRows(
  client: DatabaseTransaction,
  offered: Offered,
): Promise<ModelDeployment[]> {
  const rows = await client.modelDeployment.findMany({
    where: { ...isOffered(offered), deletedAt: null },
    orderBy: { id: "asc" },
  });
  return rows.sort((a, b) => Number(b.platform === LOCAL) - Number(a.platform === LOCAL));
}

/** Also the ones that were just deleted, because steps can still wait for them. */
export function listRowsWithSteps(
  client: DatabaseTransaction,
  offered: Offered,
): Promise<ModelDeployment[]> {
  return client.modelDeployment.findMany({
    where: {
      ...isOffered(offered),
      OR: [{ deletedAt: null }, { deletedAt: { gt: new Date(Date.now() - DAY_MS) } }],
    },
  });
}

export function findRow(
  client: DatabaseTransaction,
  offered: Offered,
  id: string,
): Promise<ModelDeployment | null> {
  return client.modelDeployment.findUnique({
    where: { ...isOffered(offered), id, deletedAt: null },
  });
}

export async function hasActiveRow(tx: DatabaseTransaction, offered: Offered): Promise<boolean> {
  return (await tx.modelDeployment.count({ where: { ...isOffered(offered), isActive: true } })) > 0;
}

export interface NewDeployment {
  platform: Platform;
  model: string;
  address: string | null;
  encryptedKey: Uint8Array<ArrayBuffer> | null;
}

export async function createRow(
  tx: DatabaseTransaction,
  { platform, model, address, encryptedKey }: NewDeployment,
): Promise<ModelDeployment> {
  return tx.modelDeployment.create({
    data: {
      ...(await describeModel(tx, platform, model)),
      platform: platform.id,
      hosting: platform.ai === "local" ? "local" : "provider",
      endpoint: address,
      encryptedKey,
      // Off for a provider until its data terms are checked.
      customerPhotosAllowed: platform.ai === "local",
      requestsPerMinute: platform.requestsPerMinute,
      maxRunningCalls: platform.maxRunningCalls,
    },
  });
}

/** Everything in a row that depends on the model. */
export async function describeModel(tx: DatabaseTransaction, platform: Platform, model: string) {
  const known = platform.knownModels[model];
  const provider_name = { provider: platform.name ?? platform.id, name: known?.name ?? model };
  const details = { license: known?.license ?? "unknown", capabilities: ["detect", "extract"] };
  const { id: modelId } = await tx.model.upsert({
    where: { provider_name },
    create: { ...provider_name, ...details },
    update: details,
    select: { id: true },
  });
  return {
    modelId,
    modelIdentifier: model,
    inputPriceMicros: known?.inputPriceMicros ?? (platform.ai === "local" ? 0 : null),
    outputPriceMicros: known?.outputPriceMicros ?? (platform.ai === "local" ? 0 : null),
  };
}

/** Makes one AI active, and the one before it not. */
export async function activateRow(tx: DatabaseTransaction, id: string): Promise<ModelDeployment> {
  await tx.modelDeployment.updateMany({
    where: { isActive: true, id: { not: id } },
    data: { isActive: false },
  });
  return tx.modelDeployment.update({ where: { id }, data: { isActive: true } });
}

/**
 * Saves the local AIs as platforms.ts describes them now, and returns the ID of the first one. When
 * no AI is active, one of them becomes active.
 */
export async function saveLocal(client: PrismaClient, platform: Platform): Promise<string> {
  return client.$transaction(async (tx) => {
    await lockDeployments(tx);
    const ids: string[] = [];
    for (const model of LOCAL_MODELS) {
      const saved = await findLocal(tx, model);
      const { id } = saved
        ? await tx.modelDeployment.update({
            where: { id: saved.id },
            data: { ...(await describeModel(tx, platform, model)), endpoint: null },
          })
        : await createRow(tx, { platform, model, address: null, encryptedKey: null });
      ids.push(id);
    }
    const [first] = ids;
    if (!first) throw new Error("VIE has no local AI");
    if ((await tx.modelDeployment.count({ where: { isActive: true } })) === 0) {
      await activateRow(tx, (await findLocal(tx, FIRST_MODEL))?.id ?? first);
    }
    return first;
  });
}

const findLocal = (tx: DatabaseTransaction, model: string): Promise<ModelDeployment | null> =>
  tx.modelDeployment.findFirst({ where: { platform: LOCAL, modelIdentifier: model } });
