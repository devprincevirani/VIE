import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
} from "@nestjs/common";
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import {
  type ChangeRecognitionProfileRequest,
  changeRecognitionProfileRequestSchema,
  type CreateRecognitionProfileRequest,
  createRecognitionProfileRequestSchema,
  type RecognitionProfile,
  type RecognitionProfileDetail,
  recognitionProfileDetailSchema,
  recognitionProfileSchema,
  type RecognitionProfilesResponse,
  recognitionProfilesResponseSchema,
  type RollbackRequest,
  rollbackRequestSchema,
} from "@vie/contracts";
import { RequestId } from "@vie/observability";
import { type IdParams, idParamsSchema } from "../../../id-params.js";
import { TEST_ORGANIZATION_ID } from "../../../request-context.js";
import { ChangeProfiles } from "../use-cases/change-profiles.js";
import { ReadProfiles } from "../use-cases/read-profiles.js";

@ApiTags("Recognition profiles")
@Controller("api/v1/recognition-profiles")
export class ProfilesController {
  constructor(
    private readonly readProfiles: ReadProfiles,
    private readonly changeProfiles: ChangeProfiles,
  ) {}

  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "List the recognition profiles",
    description:
      "In the web app they are called templates. A profile says what to look for in a photo, and what the answer looks like.",
  })
  @ApiOkResponse({
    description: "The saved profiles, with the built-in one first, and ready-made ones to copy.",
    standardSchema: recognitionProfilesResponseSchema,
  })
  list(@RequestId() requestId: string): Promise<RecognitionProfilesResponse> {
    return this.readProfiles.list({ organizationId: TEST_ORGANIZATION_ID, requestId });
  }

  @Post()
  @ApiOperation({
    summary: "Add a recognition profile",
    description: "New analyses can use it at once. Send its ID as profile_id.",
  })
  @ApiCreatedResponse({
    description: "The new profile, with version 1.",
    standardSchema: recognitionProfileSchema,
  })
  create(
    @Body({ schema: createRecognitionProfileRequestSchema }) body: CreateRecognitionProfileRequest,
    @RequestId() requestId: string,
  ): Promise<RecognitionProfile> {
    return this.changeProfiles.create({ organizationId: TEST_ORGANIZATION_ID, requestId }, body);
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Show a recognition profile and all its versions" })
  @ApiOkResponse({
    description: "The profile, with the newest version first.",
    standardSchema: recognitionProfileDetailSchema,
  })
  get(
    @Param({ schema: idParamsSchema }) { id }: IdParams,
    @RequestId() requestId: string,
  ): Promise<RecognitionProfileDetail> {
    return this.readProfiles.get({ organizationId: TEST_ORGANIZATION_ID, requestId }, id);
  }

  @Patch(":id")
  @ApiOperation({
    summary: "Change a recognition profile",
    description:
      "What you leave out stays the same. A changed task becomes a new version, and new analyses use it. Finished analyses do not change.",
  })
  @ApiOkResponse({ description: "The changed profile.", standardSchema: recognitionProfileSchema })
  change(
    @Param({ schema: idParamsSchema }) { id }: IdParams,
    @Body({ schema: changeRecognitionProfileRequestSchema }) body: ChangeRecognitionProfileRequest,
    @RequestId() requestId: string,
  ): Promise<RecognitionProfile> {
    return this.changeProfiles.change(
      { organizationId: TEST_ORGANIZATION_ID, requestId },
      id,
      body,
    );
  }

  @Post(":id/rollback")
  @HttpCode(200)
  @ApiOperation({
    summary: "Go back to another version",
    description: "New analyses use that version. The other versions stay.",
  })
  @ApiOkResponse({ description: "The changed profile.", standardSchema: recognitionProfileSchema })
  rollback(
    @Param({ schema: idParamsSchema }) { id }: IdParams,
    @Body({ schema: rollbackRequestSchema }) body: RollbackRequest,
    @RequestId() requestId: string,
  ): Promise<RecognitionProfile> {
    return this.changeProfiles.rollback(
      { organizationId: TEST_ORGANIZATION_ID, requestId },
      id,
      body,
    );
  }

  @Delete(":id")
  @HttpCode(204)
  @ApiOperation({
    summary: "Delete a recognition profile",
    description:
      "Finished analyses stay, and the name can be used again. The built-in profile cannot be deleted.",
  })
  @ApiNoContentResponse({ description: "The profile is deleted." })
  delete(
    @Param({ schema: idParamsSchema }) { id }: IdParams,
    @RequestId() requestId: string,
  ): Promise<void> {
    return this.changeProfiles.delete({ organizationId: TEST_ORGANIZATION_ID, requestId }, id);
  }
}
