import { Injectable } from "@nestjs/common";
import type {
  ChangeRecognitionProfileRequest,
  CreateRecognitionProfileRequest,
  RecognitionProfile,
  RollbackRequest,
} from "@vie/contracts";
import { ProblemException } from "@vie/service-kit";
import { Database, type DatabaseTransaction } from "../../../infrastructure/index.js";
import type { RequestContext } from "../../../request-context.js";
import {
  activateVersion,
  countProfiles,
  createProfile,
  findProfile,
  isNameTaken,
  listPublishedVersions,
  lockProfiles,
  updateProfile,
  useVersion,
} from "../data/profiles.js";
import { isBuiltIn } from "../renovation-profile.js";
import { defineTemplate } from "../rules/definition.js";
import { describeProfile } from "../rules/describe-profile.js";
import { findUnsavableText } from "../rules/unsavable-text.js";
import { Profiles } from "./profiles.js";
import { noSuchTemplate } from "./read-profiles.js";

/** Without the built-in one. */
const MAX_TEMPLATES = 200;

/** What a person does with their own templates. Nobody can change the built-in one. */
@Injectable()
export class ChangeProfiles {
  constructor(
    private readonly database: Database,
    private readonly profiles: Profiles,
  ) {}

  async create(
    { organizationId }: RequestContext,
    request: CreateRecognitionProfileRequest,
  ): Promise<RecognitionProfile> {
    refuseUnsavableText(request);
    const { name, description, task } = request;
    // The built-in profile comes first, so a person can never take its name.
    await this.profiles.getActiveVersionId(organizationId);
    return this.#change(organizationId, async (tx) => {
      // The built-in one is in this count too.
      if ((await countProfiles(tx)) > MAX_TEMPLATES) {
        throw new ProblemException(
          "conflict",
          `You have ${MAX_TEMPLATES} templates, and VIE cannot save more. Delete one first.`,
        );
      }
      const profileId = await createProfile(tx, { organizationId, name, description });
      await activateVersion(tx, { organizationId, profileId, definition: defineTemplate(task) });
      return describeOwn(tx, profileId);
    });
  }

  async change(
    { organizationId }: RequestContext,
    id: string,
    request: ChangeRecognitionProfileRequest,
  ): Promise<RecognitionProfile> {
    refuseUnsavableText(request);
    const { name, description, task } = request;
    return this.#change(organizationId, async (tx) => {
      await checkOwn(tx, id);
      if (name !== undefined || description !== undefined) {
        await updateProfile(tx, id, {
          ...(name !== undefined && { name }),
          ...(description !== undefined && { description }),
        });
      }
      if (task) {
        const definition = defineTemplate(task);
        await activateVersion(tx, { organizationId, profileId: id, definition });
      }
      return describeOwn(tx, id);
    });
  }

  /** Makes an older version active again. No version is lost. */
  rollback(
    { organizationId }: RequestContext,
    id: string,
    { version: number }: RollbackRequest,
  ): Promise<RecognitionProfile> {
    return this.#change(organizationId, async (tx) => {
      await checkOwn(tx, id);
      const versions = await listPublishedVersions(tx, id);
      const version = versions.find(({ versionNumber }) => versionNumber === number);
      if (!version) throw invalid("version", `This template has no version ${number}.`);
      await useVersion(tx, id, version.id);
      return describeOwn(tx, id);
    });
  }

  /** Only hides it, because old analyses need its versions. */
  delete({ organizationId }: RequestContext, id: string): Promise<void> {
    return this.#change(organizationId, async (tx) => {
      await checkOwn(tx, id);
      await updateProfile(tx, id, { archivedAt: new Date() });
    });
  }

  async #change<T>(
    organizationId: string,
    work: (tx: DatabaseTransaction) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.database.asOrganization(organizationId, async (tx) => {
        await lockProfiles(tx, organizationId);
        return work(tx);
      });
    } catch (error) {
      if (!isNameTaken(error)) throw error;
      throw invalid("name", "There is already a template with this name.");
    }
  }
}

async function checkOwn(tx: DatabaseTransaction, id: string): Promise<void> {
  const profile = await findProfile(tx, id);
  if (!profile) throw noSuchTemplate();
  if (isBuiltIn(profile)) {
    throw new ProblemException(
      "conflict",
      `The template "${profile.name}" comes with VIE and cannot be changed or deleted. Make a new template instead.`,
    );
  }
}

async function describeOwn(tx: DatabaseTransaction, id: string): Promise<RecognitionProfile> {
  const profile = await findProfile(tx, id);
  if (!profile) throw noSuchTemplate();
  return describeProfile(profile, false);
}

function refuseUnsavableText(request: object): void {
  const path = findUnsavableText(request);
  if (path !== undefined) {
    throw invalid(path, "This text has a character that VIE cannot save. Type it again.");
  }
}

const invalid = (path: string, message: string): ProblemException =>
  new ProblemException("invalid_request", "Some fields are not valid.", [{ path, message }]);
