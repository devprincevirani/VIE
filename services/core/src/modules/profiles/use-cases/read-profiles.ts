import { Injectable } from "@nestjs/common";
import type { RecognitionProfileDetail, RecognitionProfilesResponse } from "@vie/contracts";
import { ProblemException } from "@vie/service-kit";
import { Database } from "../../../infrastructure/index.js";
import type { RequestContext } from "../../../request-context.js";
import { findProfile, listProfiles, listPublishedVersions } from "../data/profiles.js";
import { readyMadeProfiles } from "../ready-made/index.js";
import { isBuiltIn } from "../renovation-profile.js";
import { compareProfiles, describeProfile, describeVersion } from "../rules/describe-profile.js";
import { Profiles } from "./profiles.js";

/** Shows the recognition profiles, which people know as templates. */
@Injectable()
export class ReadProfiles {
  constructor(
    private readonly database: Database,
    private readonly profiles: Profiles,
  ) {}

  async list({ organizationId }: RequestContext): Promise<RecognitionProfilesResponse> {
    // Creates the built-in profile when nobody has used it yet.
    await this.profiles.getActiveVersionId(organizationId);
    const saved = await this.database.asOrganization(organizationId, listProfiles);
    return {
      items: saved
        .map((profile) => describeProfile(profile, isBuiltIn(profile)))
        .sort(compareProfiles),
      ready_made: readyMadeProfiles,
    };
  }

  get({ organizationId }: RequestContext, id: string): Promise<RecognitionProfileDetail> {
    return this.database.asOrganization(organizationId, async (tx) => {
      const profile = await findProfile(tx, id);
      if (!profile) throw noSuchTemplate();
      const versions = await listPublishedVersions(tx, id);
      return {
        ...describeProfile(profile, isBuiltIn(profile)),
        versions: versions.map((version) => describeVersion(version, profile.activeVersion?.id)),
      };
    });
  }
}

export const noSuchTemplate = (): ProblemException =>
  new ProblemException("not_found", "There is no template with this ID.");
