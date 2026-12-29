import { createHash } from "node:crypto";
import { Prisma } from "../../../generated/prisma/client.js";
import type { DatabaseTransaction } from "../../../infrastructure/index.js";
import type { BuiltInProfile, ProfileDefinition } from "../rules/definition.js";

/** The ID of the active version, if it has this content. */
export async function findActiveVersionId(
  tx: DatabaseTransaction,
  { name, definition }: BuiltInProfile,
): Promise<string | undefined> {
  const profile = await tx.recognitionProfile.findFirst({
    where: { name, archivedAt: null, activeVersion: { definitionHash: hashOf(definition) } },
    select: { activeVersionId: true },
  });
  return profile?.activeVersionId ?? undefined;
}

/**
 * Creates the organization and the built-in profile if they do not exist, and locks the profile.
 * A person's profile can never have this name, because the built-in one is always there first.
 */
export async function lockProfile(
  tx: DatabaseTransaction,
  organizationId: string,
  { name, description }: BuiltInProfile,
): Promise<string> {
  // Until M4 adds more organizations, whatever needs this one first creates it.
  await tx.organization.createMany({
    data: { id: organizationId, name: "Test organization", kind: "internal" },
    skipDuplicates: true,
  });
  await tx.recognitionProfile.createMany({
    data: { organizationId, name, description },
    skipDuplicates: true,
  });
  const [profile] = await tx.$queryRaw<[{ id: string }]>`
    SELECT id FROM recognition_profiles
    WHERE organization_id = ${organizationId}::uuid AND name = ${name} AND archived_at IS NULL
    FOR UPDATE`;
  return profile.id;
}

/** Uses the published version with this content if there is one, and publishes one otherwise. */
export async function activateVersion(
  tx: DatabaseTransaction,
  version: {
    organizationId: string;
    profileId: string;
    definition: ProfileDefinition;
  },
): Promise<string> {
  const { profileId, definition } = version;
  const definitionHash = hashOf(definition);
  const versions = await tx.profileVersion.findMany({
    where: { profileId },
    select: { id: true, versionNumber: true, definitionHash: true, status: true },
    orderBy: { versionNumber: "desc" },
  });
  const existing = versions.find(
    (each) => each.status === "published" && each.definitionHash === definitionHash,
  );
  const { id } =
    existing ??
    (await tx.profileVersion.create({
      data: {
        ...version,
        definition: definition as unknown as Prisma.InputJsonObject,
        definitionHash,
        versionNumber: (versions[0]?.versionNumber ?? 0) + 1,
        status: "published",
        publishedAt: new Date(),
      },
    }));
  await useVersion(tx, profileId, id);
  return id;
}

/** New analyses use this version. */
export async function useVersion(
  tx: DatabaseTransaction,
  profileId: string,
  versionId: string,
): Promise<void> {
  await tx.recognitionProfile.update({
    where: { id: profileId },
    data: { activeVersionId: versionId },
  });
}

export function getVersions(tx: DatabaseTransaction, ids: string[]) {
  return tx.profileVersion.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      profileId: true,
      versionNumber: true,
      definition: true,
      profile: { select: { name: true } },
    },
  });
}

/** Not of a deleted profile. */
export async function findActiveVersionOf(
  tx: DatabaseTransaction,
  profileId: string,
): Promise<string | undefined> {
  const profile = await tx.recognitionProfile.findFirst({
    where: { id: profileId, archivedAt: null },
    select: { activeVersionId: true },
  });
  return profile?.activeVersionId ?? undefined;
}

const withActiveVersion = {
  id: true,
  name: true,
  description: true,
  updatedAt: true,
  activeVersion: { select: { id: true, versionNumber: true, definition: true } },
} as const;

/** Not the deleted ones. */
export function listProfiles(tx: DatabaseTransaction) {
  return tx.recognitionProfile.findMany({
    where: { archivedAt: null },
    select: withActiveVersion,
  });
}

export function countProfiles(tx: DatabaseTransaction): Promise<number> {
  return tx.recognitionProfile.count({ where: { archivedAt: null } });
}

/** null when it is deleted or belongs to another organization. */
export function findProfile(tx: DatabaseTransaction, id: string) {
  return tx.recognitionProfile.findFirst({
    where: { id, archivedAt: null },
    select: withActiveVersion,
  });
}

/** Newest first. */
export function listPublishedVersions(tx: DatabaseTransaction, profileId: string) {
  return tx.profileVersion.findMany({
    where: { profileId, status: "published" },
    select: { id: true, versionNumber: true, definition: true, createdAt: true },
    orderBy: { versionNumber: "desc" },
  });
}

/**
 * Changes by people wait here for each other, so two of them cannot both add the last template that
 * is allowed. New analyses do not wait.
 */
export async function lockProfiles(tx: DatabaseTransaction, organizationId: string): Promise<void> {
  await tx.$queryRaw`
    SELECT id FROM organizations WHERE id = ${organizationId}::uuid FOR NO KEY UPDATE`;
}

export async function createProfile(
  tx: DatabaseTransaction,
  profile: { organizationId: string; name: string; description: string },
): Promise<string> {
  const { id } = await tx.recognitionProfile.create({ data: profile, select: { id: true } });
  return id;
}

export async function updateProfile(
  tx: DatabaseTransaction,
  id: string,
  data: { name?: string; description?: string; archivedAt?: Date },
): Promise<void> {
  await tx.recognitionProfile.update({ where: { id }, data });
}

/** The unique index on names refused a new or changed profile. */
export function isNameTaken(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002" &&
    error.meta?.modelName === "RecognitionProfile"
  );
}

function hashOf(definition: ProfileDefinition): string {
  return createHash("sha256").update(JSON.stringify(definition)).digest("hex");
}
