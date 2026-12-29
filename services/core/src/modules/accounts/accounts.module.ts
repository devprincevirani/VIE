import { type DynamicModule, Module } from "@nestjs/common";
import { ProfilesModule } from "../profiles/index.js";
import { ACCOUNTS_OPTIONS, type AccountsOptions } from "./accounts-options.js";
import { Accounts } from "./accounts.js";
import { AuthController } from "./auth.controller.js";
import { PasswordAttempts } from "./password-attempts.js";
import { Passwords } from "./passwords.js";
import { SessionCookie } from "./session-cookie.js";
import { Sessions } from "./sessions.js";
import { SignInGuard } from "./sign-in.guard.js";
import { UsersController } from "./users.controller.js";
import { Users } from "./users.js";

@Module({})
export class AccountsModule {
  static forRoot(options: AccountsOptions): DynamicModule {
    return {
      module: AccountsModule,
      imports: [ProfilesModule],
      controllers: [AuthController, UsersController],
      providers: [
        { provide: ACCOUNTS_OPTIONS, useValue: options },
        { provide: SessionCookie, useValue: new SessionCookie(options.isPublic) },
        Accounts,
        PasswordAttempts,
        Passwords,
        Sessions,
        SignInGuard,
        Users,
      ],
      exports: [Sessions, SessionCookie, SignInGuard],
    };
  }
}
