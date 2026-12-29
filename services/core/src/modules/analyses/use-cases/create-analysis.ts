import { Injectable, Logger } from "@nestjs/common";
import type { Analysis, CreateAnalysisRequest } from "@vie/contracts";
import { ProblemException } from "@vie/service-kit";
import { Database } from "../../../infrastructure/index.js";
import type { RequestContext, UserContext } from "../../../request-context.js";
import { AiModels } from "../../ai-models/index.js";
import { Images } from "../../images/index.js";
import { Profiles } from "../../profiles/index.js";
import { createAnalysis } from "../data/analyses.js";
import { isWaiting } from "../rules/image-state.js";
import { ContinueWithImage } from "./continue-with-image.js";
import { GetAnalysis } from "./get-analysis.js";

const wrongField = (path: string, message: string): ProblemException =>
  new ProblemException("invalid_request", "Some fields are not valid.", [{ path, message }]);

@Injectable()
export class CreateAnalysis {
  readonly #logger = new Logger(CreateAnalysis.name);

  constructor(
    private readonly database: Database,
    private readonly aiModels: AiModels,
    private readonly images: Images,
    private readonly profiles: Profiles,
    private readonly continueWithImage: ContinueWithImage,
    private readonly getAnalysis: GetAnalysis,
  ) {}

  async run(context: UserContext, request: CreateAnalysisRequest): Promise<Analysis> {
    const { organizationId } = context;
    const aiModel = await this.aiModels.find(context, request.ai_model_id);
    if (!aiModel) {
      throw wrongField("ai_model_id", "There is no AI with this ID.");
    }
    const [imageId = ""] = request.image_ids;
    const image = await this.images.find(context, imageId);
    if (!image) {
      throw wrongField("image_ids.0", "There is no photo with this ID.");
    }
    const profileVersionId = request.profile_id
      ? await this.profiles.findActiveVersionOf(organizationId, request.profile_id)
      : await this.profiles.getActiveVersionId(organizationId);
    if (!profileVersionId) {
      throw wrongField("profile_id", "There is no template with this ID.");
    }

    const id = await this.database.asOrganization(organizationId, async (tx) => {
      const createdId = await createAnalysis(tx, {
        organizationId,
        profileVersionId,
        aiModelId: aiModel.id,
        ai: aiModel.ai,
        aiName: aiModel.platform_name,
        createdBy: context.user.id,
        imageId,
      });
      await this.continueWithImage.run(tx, context, imageId, image);
      return createdId;
    });
    if (isWaiting(image)) await this.#askAgain(context, imageId);
    return this.getAnalysis.run(context, id);
  }

  /**
   * The message that the photo is ready can arrive after the first question and before the
   * analysis is saved. Then no other message comes. The answer counts for every analysis that waits
   * for this photo, so it must not depend on the person.
   */
  async #askAgain(context: RequestContext, imageId: string): Promise<void> {
    try {
      const image = await this.images.findOfAnyone(context, imageId);
      await this.database.asOrganization(context.organizationId, (tx) =>
        this.continueWithImage.run(tx, context, imageId, image),
      );
    } catch (error) {
      // The analysis is saved, and CheckAnalyses asks again later.
      this.#logger.warn({ err: error }, "Could not ask for the photo again");
    }
  }
}
