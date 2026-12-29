import { createHash, randomBytes } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import { ProblemException } from "@vie/service-kit";
import { Database, type DatabaseTransaction } from "../../infrastructure/index.js";
import type { SignedIn } from "../../request-context.js";
import { toUser } from "./to-user.js";

export const SESSION_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
/** So a problem with a login can still be found some time later. */
const KEEP_OLD_DAYS = 30;

/** The database has only the hash of the value in the cookie. */
const hashOf = (token: string): string => createHash("sha256").update(token).digest("hex");

@Injectable()
export class Sessions {
  readonly #logger = new Logger(Sessions.name);

  constructor(private readonly database: Database) {}

  /** Logs a person in, and gives the value for the cookie of this browser. */
  async start(
    tx: DatabaseTransaction,
    { userId, organizationId }: { userId: string; organizationId: string },
  ): Promise<string> {
    const now = Date.now();
    // Without a regular task for it, this is where the old sessions of a person go away.
    await tx.session.deleteMany({
      where: { userId, expiresAt: { lt: new Date(now - KEEP_OLD_DAYS * DAY_MS) } },
    });
    const token = randomBytes(32).toString("base64url");
    await tx.session.create({
      data: {
        userId,
        organizationId,
        tokenHash: hashOf(token),
        expiresAt: new Date(now + SESSION_DAYS * DAY_MS),
      },
    });
    return token;
  }

  /** null when the value is unknown or too old, or when the person may not log in anymore. */
  async find(token: string): Promise<SignedIn | null> {
    try {
      return await this.#find(token);
    } catch (error) {
      if (error instanceof ProblemException) throw error;
      this.#logger.warn({ err: error }, "Could not look for the session");
      throw new ProblemException("service_unavailable");
    }
  }

  async end(tx: DatabaseTransaction, sessionId: string): Promise<void> {
    await tx.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** The same for the value of a cookie. Does nothing when it is unknown. */
  async endByToken(tx: DatabaseTransaction, token: string): Promise<void> {
    await tx.session.updateMany({
      where: { tokenHash: hashOf(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Logs a person out in every browser. */
  async endAll(tx: DatabaseTransaction, userId: string): Promise<void> {
    await tx.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async #find(token: string): Promise<SignedIn | null> {
    const session = await this.database.client.session.findUnique({
      where: { tokenHash: hashOf(token) },
      include: { user: { omit: { passwordHash: true } } },
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date()) return null;
    const { id: sessionId, organizationId, user } = session;
    if (user.disabledAt) return null;
    // Read for every request, so another role counts at once.
    const membership = await this.database.asOrganization(organizationId, (tx) =>
      tx.membership.findUnique({
        where: { organizationId_userId: { organizationId, userId: user.id } },
      }),
    );
    return membership && { sessionId, organizationId, user: toUser(user, membership.role) };
  }
}
