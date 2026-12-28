import type { RecognitionProfile, RecognitionProfileDetail } from "@vie/contracts";
import { profileDefinitionSchema } from "./definition.js";

interface SavedVersion {
  id: string;
  versionNumber: number;
  definition: unknown;
}
export interface SavedProfile {
  id: string;
  name: string;
  description: string;
  updatedAt: Date;
  activeVersion: SavedVersion | null;
}

export function describeProfile(
  { id, name, description, updatedAt, activeVersion }: SavedProfile,
  isBuiltIn: boolean,
): RecognitionProfile {
  // Both are saved together, so this never happens.
  if (!activeVersion) throw new Error(`The profile ${id} has no active version`);
  return {
    id,
    name,
    description,
    is_built_in: isBuiltIn,
    version: activeVersion.versionNumber,
    task: profileDefinitionSchema.parse(activeVersion.definition).task,
    updated_at: updatedAt.toISOString(),
  };
}

export function describeVersion(
  { id, versionNumber, createdAt, definition }: SavedVersion & { createdAt: Date },
  activeId: string | undefined,
): RecognitionProfileDetail["versions"][number] {
  return {
    number: versionNumber,
    created_at: createdAt.toISOString(),
    is_active: id === activeId,
    task: profileDefinitionSchema.parse(definition).task,
  };
}

/** The built-in one first, then by name. */
export function compareProfiles(a: RecognitionProfile, b: RecognitionProfile): number {
  return (
    Number(b.is_built_in) - Number(a.is_built_in) ||
    a.name.localeCompare(b.name, "en", { numeric: true })
  );
}
