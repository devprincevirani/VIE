import { Body, Controller, Get, Header, Param, Patch, Post } from "@nestjs/common";
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  type ChangeUserRequest,
  changeUserRequestSchema,
  type CreateUserRequest,
  createUserRequestSchema,
  type User,
  userSchema,
  type UsersResponse,
  usersResponseSchema,
} from "@vie/contracts";
import { AdminOnly, CurrentSession } from "../../access.js";
import { type IdParams, idParamsSchema } from "../../id-params.js";
import type { SignedIn } from "../../request-context.js";
import { Users } from "./users.js";

@ApiTags("Users")
@Controller("api/v1/users")
@AdminOnly()
export class UsersController {
  constructor(private readonly users: Users) {}

  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "List the people who have an account",
    description: "Only for an admin. Also has the people who are blocked.",
  })
  @ApiOkResponse({ description: "Everyone, by name.", standardSchema: usersResponseSchema })
  list(@CurrentSession() signedIn: SignedIn): Promise<UsersResponse> {
    return this.users.list(signedIn);
  }

  @Post()
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Add a person",
    description: "Only for an admin, who gives the password to the person. VIE sends no email.",
  })
  @ApiCreatedResponse({ description: "The new person.", standardSchema: userSchema })
  create(
    @Body({ schema: createUserRequestSchema }) body: CreateUserRequest,
    @CurrentSession() signedIn: SignedIn,
  ): Promise<User> {
    return this.users.create(signedIn, body);
  }

  @Patch(":id")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Change, block or unblock a person",
    description:
      "Only for an admin. What you leave out stays the same. A new password, another role and a block log the person out everywhere. There is always an admin left who can log in.",
  })
  @ApiOkResponse({ description: "The changed person.", standardSchema: userSchema })
  change(
    @Param({ schema: idParamsSchema }) { id }: IdParams,
    @Body({ schema: changeUserRequestSchema }) body: ChangeUserRequest,
    @CurrentSession() signedIn: SignedIn,
  ): Promise<User> {
    return this.users.change(signedIn, id, body);
  }
}
