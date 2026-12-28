import { createHash } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { Database, type DatabaseTransaction } from "../../../infrastructure/index.js";
import { activateVersion, findActiveVersionId, getVersion, lockProfile } from "../data/profiles.js";
import { renovationProfile } from "../renovation-profile.js";
import {
  type BuiltInProfile,
  type ProfileDefinition,
  profileDefinitionSchema,
} from "../rules/definition.js";

export interface ProfileVersion {
  profileId: string;
  versionNumber: number;
  definition: ProfileDefinition;
}

@Injectable()
export class Profiles {
  constructor(private readonly database: Database) {}

  /**
   * The ID of the version that a new analysis uses. The first call creates it, and so does the
   * first call after a change of the profile in the code.
   */
  getActiveVersionId(
    organizationId: string,
    profile: BuiltInProfile = renovationProfile,
  ): Promise<string> {
    const { name, definition } = profile;
    const definitionHash = createHash("sha256").update(JSON.stringify(definition)).digest("hex");
    return this.database.asOrganization(organizationId, async (tx) => {
      const activeId = await findActiveVersionId(tx, name, definitionHash);
      if (activeId) return activeId;
      // Another process that does the same waits here, and then finds the version.
      const profileId = await lockProfile(tx, organizationId, profile);
      return activateVersion(tx, { organizationId, profileId, definitionHash, definition });
    });
  }

  async getVersion(tx: DatabaseTransaction, id: string): Promise<ProfileVersion> {
    const version = await getVersion(tx, id);
    return { ...version, definition: profileDefinitionSchema.parse(version.definition) };
  }
}
