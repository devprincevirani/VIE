import type { DatabaseTransaction } from "../../../infrastructure/index.js";
import type { BuiltInProfile } from "../rules/definition.js";

export async function findActiveVersionId(
  tx: DatabaseTransaction,
  name: string,
  definitionHash: string,
): Promise<string | undefined> {
  const profile = await tx.recognitionProfile.findFirst({
    where: { name, activeVersion: { definitionHash } },
    select: { activeVersionId: true },
  });
  return profile?.activeVersionId ?? undefined;
}

/** Creates the organization and the profile if they do not exist, and locks the profile. */
export async function lockProfile(
  tx: DatabaseTransaction,
  organizationId: string,
  { name, description }: BuiltInProfile,
): Promise<string> {
  // Until M4 adds accounts, nothing else creates an organization.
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
    WHERE organization_id = ${organizationId}::uuid AND name = ${name} FOR UPDATE`;
  return profile.id;
}

/** Uses the published version with this content if there is one, and publishes one otherwise. */
export async function activateVersion(
  tx: DatabaseTransaction,
  version: {
    organizationId: string;
    profileId: string;
    definitionHash: string;
    definition: BuiltInProfile["definition"];
  },
): Promise<string> {
  const { profileId, definitionHash } = version;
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
        versionNumber: (versions[0]?.versionNumber ?? 0) + 1,
        status: "published",
        publishedAt: new Date(),
      },
    }));
  await tx.recognitionProfile.update({ where: { id: profileId }, data: { activeVersionId: id } });
  return id;
}

export function getVersion(
  tx: DatabaseTransaction,
  id: string,
): Promise<{ profileId: string; versionNumber: number; definition: unknown }> {
  return tx.profileVersion.findUniqueOrThrow({
    where: { id },
    select: { profileId: true, versionNumber: true, definition: true },
  });
}
