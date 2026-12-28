import { Injectable } from "@nestjs/common";
import { Database, type DatabaseTransaction } from "../../../infrastructure/index.js";
import {
  activateVersion,
  findActiveVersionId,
  findActiveVersionOf,
  getVersions,
  lockProfile,
} from "../data/profiles.js";
import { renovationProfile } from "../renovation-profile.js";
import {
  type BuiltInProfile,
  type ProfileDefinition,
  profileDefinitionSchema,
} from "../rules/definition.js";

export interface ProfileVersion {
  profileId: string;
  /** The name of the profile today. */
  name: string;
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
    return this.database.asOrganization(organizationId, async (tx) => {
      const activeId = await findActiveVersionId(tx, profile);
      if (activeId) return activeId;
      // Another process that does the same waits here, and then finds the version.
      const profileId = await lockProfile(tx, organizationId, profile);
      return activateVersion(tx, {
        organizationId,
        profileId,
        definition: profile.definition,
      });
    });
  }

  /** The ID of the active version of a profile that a person chose, or undefined without one. */
  findActiveVersionOf(organizationId: string, profileId: string): Promise<string | undefined> {
    return this.database.asOrganization(organizationId, (tx) => findActiveVersionOf(tx, profileId));
  }

  async getVersion(tx: DatabaseTransaction, id: string): Promise<ProfileVersion> {
    const version = (await this.getVersions(tx, [id])).get(id);
    if (!version) throw new Error(`There is no profile version ${id}`);
    return version;
  }

  /** By the ID of the version. */
  async getVersions(tx: DatabaseTransaction, ids: string[]): Promise<Map<string, ProfileVersion>> {
    const versions = await getVersions(tx, [...new Set(ids)]);
    return new Map(
      versions.map(({ id, profileId, versionNumber, profile, definition }) => [
        id,
        {
          profileId,
          versionNumber,
          name: profile.name,
          definition: profileDefinitionSchema.parse(definition),
        },
      ]),
    );
  }
}
