import type { IncomingMessage, ServerResponse } from "node:http";
import { Body, Controller, Get, Header, HttpCode, Inject, Post, Req, Res } from "@nestjs/common";
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import {
  type ChangePasswordRequest,
  changePasswordRequestSchema,
  type LoginRequest,
  loginRequestSchema,
  type MeResponse,
  meResponseSchema,
  type SetupRequest,
  setupRequestSchema,
  type User,
  userSchema,
} from "@vie/contracts";
import { CurrentSession, Public } from "../../access.js";
import type { SignedIn } from "../../request-context.js";
import { ACCOUNTS_OPTIONS, type AccountsOptions } from "./accounts-options.js";
import { Accounts, type Browser } from "./accounts.js";
import { internetAddressOf } from "./internet-address.js";
import { SessionCookie } from "./session-cookie.js";

@ApiTags("Login")
@Controller("api/v1/auth")
export class AuthController {
  constructor(
    private readonly accounts: Accounts,
    private readonly cookie: SessionCookie,
    @Inject(ACCOUNTS_OPTIONS) private readonly options: AccountsOptions,
  ) {}

  @Get("me")
  @Public()
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Say who is logged in",
    description: "Works without a login. It also says when VIE has no accounts yet.",
  })
  @ApiOkResponse({
    description: "The person, or that someone has to log in or set up VIE first.",
    standardSchema: meResponseSchema,
  })
  me(@Req() request: IncomingMessage): Promise<MeResponse> {
    return this.accounts.whoIs(this.cookie.read(request));
  }

  @Post("setup")
  @Public()
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Make the first account",
    description:
      "Works only while VIE has no accounts. This person is an admin, and is logged in. A VIE on the internet also asks for its own password.",
  })
  @ApiCreatedResponse({
    description: "The admin, and a cookie for the login.",
    standardSchema: userSchema,
  })
  async setUp(
    @Body({ schema: setupRequestSchema }) body: SetupRequest,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<User> {
    const { user, token } = await this.accounts.setUp(body, this.#browserOf(request));
    this.cookie.write(response, token);
    return user;
  }

  @Post("login")
  @Public()
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Log in",
    description:
      "After 10 wrong passwords within 15 minutes, this email address has to wait 15 minutes.",
  })
  @ApiOkResponse({
    description: "The person, and a cookie for the login.",
    standardSchema: userSchema,
  })
  async logIn(
    @Body({ schema: loginRequestSchema }) body: LoginRequest,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<User> {
    const { user, token } = await this.accounts.logIn(body, this.#browserOf(request));
    this.cookie.write(response, token);
    return user;
  }

  @Post("logout")
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Log out", description: "Only in this browser." })
  @ApiNoContentResponse({ description: "Nobody is logged in here anymore." })
  async logOut(
    @CurrentSession() signedIn: SignedIn,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<void> {
    await this.accounts.logOut(signedIn);
    this.cookie.remove(response);
  }

  @Post("password")
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Change your own password",
    description: "Logs you out in every other browser.",
  })
  @ApiNoContentResponse({
    description: "The new password works, and this browser has a new cookie.",
  })
  async changePassword(
    @Body({ schema: changePasswordRequestSchema }) body: ChangePasswordRequest,
    @CurrentSession() signedIn: SignedIn,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<void> {
    const token = await this.accounts.changePassword(signedIn, body, this.#browserOf(request));
    this.cookie.write(response, token);
  }

  #browserOf(request: IncomingMessage): Browser {
    return {
      token: this.cookie.read(request),
      internetAddress: internetAddressOf(request, this.options.isBehindCloudflare),
    };
  }
}
