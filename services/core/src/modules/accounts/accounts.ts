import { createHash, timingSafeEqual } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import type {
  ChangePasswordRequest,
  LoginRequest,
  MeResponse,
  SetupRequest,
  User,
} from "@vie/contracts";
import { ProblemException } from "@vie/service-kit";
import type { User as UserRow } from "../../generated/prisma/client.js";
import { Database } from "../../infrastructure/index.js";
import type { SignedIn } from "../../request-context.js";
import { Profiles } from "../profiles/index.js";
import { ACCOUNTS_OPTIONS, type AccountsOptions } from "./accounts-options.js";
import { PasswordAttempts } from "./password-attempts.js";
import { Passwords } from "./passwords.js";
import { addMember, hasMembers, lockMembers, lockPerson, refuseTakenEmail } from "./people.js";
import { Sessions } from "./sessions.js";
import { toUser } from "./to-user.js";

/** The browser that asks. */
export interface Browser {
  /** The value of its cookie, which can be old or made up. */
  token: string | undefined;
  internetAddress: string | null;
}

/** A person who just logged in, with the value for their cookie. */
export interface NewLogin {
  user: User;
  token: string;
}

/**
 * What people do with their own account. The bodies hold passwords, so they must never be in a log
 * line or an error.
 */
@Injectable()
export class Accounts {
  readonly #logger = new Logger(Accounts.name);
  readonly #organizationId: string;
  readonly #setupPassword: string | undefined;

  constructor(
    private readonly database: Database,
    private readonly sessions: Sessions,
    private readonly passwords: Passwords,
    private readonly attempts: PasswordAttempts,
    private readonly profiles: Profiles,
    @Inject(ACCOUNTS_OPTIONS) { organizationId, setupPassword }: AccountsOptions,
  ) {
    this.#organizationId = organizationId;
    this.#setupPassword = setupPassword;
  }

  async whoIs(token: string | undefined): Promise<MeResponse> {
    const signedIn = token ? await this.sessions.find(token) : null;
    if (signedIn) return { state: "logged_in", user: signedIn.user };
    if (await this.#isSetUp()) return { state: "logged_out" };
    return { state: "setup_needed", needs_vie_password: this.#setupPassword !== undefined };
  }

  async setUp(
    { vie_password, name, email, password }: SetupRequest,
    { internetAddress }: Browser,
  ): Promise<NewLogin> {
    const organizationId = this.#organizationId;
    // First, so nobody can keep a VIE busy that has its admin already.
    if (await this.#isSetUp()) throw alreadySetUp();
    if (this.#setupPassword !== undefined) {
      const isRight = isSame(vie_password ?? "", this.#setupPassword);
      // No email address, or a stranger could keep the owner waiting here.
      const allowed = await this.attempts.check({ email: null, internetAddress }, () =>
        Promise.resolve(isRight || null),
      );
      if (!allowed) throw wrongField("vie_password", "This is not the VIE password.");
    }
    // On a new VIE this also creates the organization.
    await this.profiles.getActiveVersionId(organizationId);
    const passwordHash = await this.passwords.hash(password);
    return refuseTakenEmail(() =>
      this.database.asOrganization(organizationId, async (tx) => {
        await lockMembers(tx, organizationId);
        if (await hasMembers(tx)) throw alreadySetUp();
        const person = { name, email, passwordHash, role: "admin" } as const;
        const row = await addMember(tx, organizationId, person);
        const token = await this.sessions.start(tx, { userId: row.id, organizationId });
        return { user: toUser(row, "admin"), token };
      }),
    );
  }

  async logIn({ email, password }: LoginRequest, browser: Browser): Promise<NewLogin> {
    const organizationId = this.#organizationId;
    const { internetAddress } = browser;
    const person = await this.attempts.check({ email, internetAddress }, () =>
      this.#findByPassword(email, password),
    );
    if (!person) throw wrongLogin();
    return this.database.asOrganization(organizationId, async (tx) => {
      const row = await lockPerson(tx, person.id);
      if (row.passwordHash !== person.passwordHash) throw wrongLogin();
      const membership = await tx.membership.findUnique({
        where: { organizationId_userId: { organizationId, userId: row.id } },
      });
      if (!membership) throw wrongLogin();
      if (row.disabledAt) {
        throw new ProblemException(
          "forbidden",
          "An admin blocked your account. Ask them to unblock it.",
        );
      }
      if (browser.token) await this.sessions.endByToken(tx, browser.token);
      const token = await this.sessions.start(tx, { userId: row.id, organizationId });
      return { user: toUser(row, membership.role), token };
    });
  }

  logOut({ sessionId, organizationId }: SignedIn): Promise<void> {
    return this.database.asOrganization(organizationId, (tx) => this.sessions.end(tx, sessionId));
  }

  /** Gives the value for the new cookie of this browser. */
  async changePassword(
    { organizationId, user: { email } }: SignedIn,
    { current_password, new_password }: ChangePasswordRequest,
    { internetAddress }: Browser,
  ): Promise<string> {
    const person = await this.attempts.check({ email, internetAddress }, () =>
      this.#findByPassword(email, current_password),
    );
    if (!person) {
      throw wrongField("current_password", "This is not your current password.");
    }
    const passwordHash = await this.passwords.hash(new_password);
    return this.database.asOrganization(organizationId, async (tx) => {
      const row = await lockPerson(tx, person.id);
      if (row.passwordHash !== person.passwordHash || row.disabledAt) {
        // An admin was faster, and that already ended this session.
        throw new ProblemException("unauthorized", "Log in first.");
      }
      await tx.user.update({ where: { id: row.id }, data: { passwordHash } });
      await this.sessions.endAll(tx, row.id);
      return this.sessions.start(tx, { userId: row.id, organizationId });
    });
  }

  #isSetUp(): Promise<boolean> {
    return this.database.asOrganization(this.#organizationId, hasMembers);
  }

  /** null when nobody has this address or when the password is wrong, after the same work. */
  async #findByPassword(email: string, password: string): Promise<UserRow | null> {
    const person = await this.#findByEmail(email);
    return (await this.passwords.isRight(password, person?.passwordHash)) ? person : null;
  }

  async #findByEmail(email: string): Promise<UserRow | null> {
    try {
      return await this.database.client.user.findUnique({ where: { email } });
    } catch (error) {
      this.#logger.warn({ err: error }, "Could not look for a person");
      throw new ProblemException("service_unavailable");
    }
  }
}

const wrongLogin = () =>
  new ProblemException("unauthorized", "The email address or the password is wrong.");

const wrongField = (path: string, message: string) =>
  new ProblemException("invalid_request", "Some fields are not valid.", [{ path, message }]);

/** Two hashes have the same length, and comparing them always takes the same time. */
const isSame = (given: string, right: string): boolean => {
  const [one, other] = [given, right].map((text) => createHash("sha256").update(text).digest());
  return one !== undefined && other !== undefined && timingSafeEqual(one, other);
};

const alreadySetUp = () =>
  new ProblemException("conflict", "VIE already has an admin account. Log in instead.");
