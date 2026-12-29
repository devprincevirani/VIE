import { Injectable } from "@nestjs/common";
import type { ChangeUserRequest, CreateUserRequest, User, UsersResponse } from "@vie/contracts";
import { ProblemException } from "@vie/service-kit";
import { Database, type DatabaseTransaction } from "../../infrastructure/index.js";
import type { SignedIn } from "../../request-context.js";
import { PasswordAttempts } from "./password-attempts.js";
import { Passwords } from "./passwords.js";
import { addMember, lockMembers, lockPerson, refuseTakenEmail } from "./people.js";
import { Sessions } from "./sessions.js";
import { toUser } from "./to-user.js";

const byName = new Intl.Collator("en", { sensitivity: "base", numeric: true });

/** What an admin does with the accounts of others. The bodies can hold a password. */
@Injectable()
export class Users {
  constructor(
    private readonly database: Database,
    private readonly sessions: Sessions,
    private readonly passwords: Passwords,
    private readonly attempts: PasswordAttempts,
  ) {}

  async list({ organizationId }: SignedIn): Promise<UsersResponse> {
    const members = await this.database.asOrganization(organizationId, (tx) =>
      tx.membership.findMany({
        include: { user: { omit: { passwordHash: true } } },
        orderBy: { id: "asc" },
      }),
    );
    const items = members.map(({ user, role }) => toUser(user, role));
    return { items: items.sort((one, other) => byName.compare(one.name, other.name)) };
  }

  async create(
    { organizationId }: SignedIn,
    { password, ...person }: CreateUserRequest,
  ): Promise<User> {
    const passwordHash = await this.passwords.hash(password);
    return refuseTakenEmail(() =>
      this.database.asOrganization(organizationId, async (tx) => {
        const row = await addMember(tx, organizationId, { ...person, passwordHash });
        return toUser(row, person.role);
      }),
    );
  }

  async change(signedIn: SignedIn, givenId: string, changes: ChangeUserRequest): Promise<User> {
    const { organizationId } = signedIn;
    const { name, role, password, is_blocked } = changes;
    // The same ID can also come in capital letters.
    const id = givenId.toLowerCase();
    if (id === signedIn.user.id && (role ?? password ?? is_blocked) !== undefined) {
      throw new ProblemException(
        "conflict",
        "You cannot change your own role, block yourself, or set your own password here. Another admin can, and you can change your password yourself.",
      );
    }
    const passwordHash = password === undefined ? undefined : await this.passwords.hash(password);
    const user = await this.database.asOrganization(organizationId, async (tx) => {
      await lockMembers(tx, organizationId);
      const membership = await tx.membership.findUnique({
        where: { organizationId_userId: { organizationId, userId: id } },
      });
      if (!membership) {
        throw new ProblemException("not_found", "There is no person with this ID.");
      }
      // Waits for a login of this person that is happening now, so its session ends below as well.
      const row = await lockPerson(tx, id);
      const newRole = role ?? membership.role;
      const isBlocked = is_blocked ?? row.disabledAt !== null;
      const wasActiveAdmin = membership.role === "admin" && row.disabledAt === null;
      if (wasActiveAdmin && (newRole !== "admin" || isBlocked)) await refuseLastAdmin(tx, id);

      if (newRole !== membership.role) {
        await tx.membership.update({ where: { id: membership.id }, data: { role: newRole } });
      }
      const changed = await tx.user.update({
        where: { id },
        data: {
          ...(name !== undefined && { name }),
          ...(passwordHash !== undefined && { passwordHash }),
          disabledAt: isBlocked ? (row.disabledAt ?? new Date()) : null,
        },
      });
      const isNewlyBlocked = isBlocked && row.disabledAt === null;
      if (passwordHash !== undefined || newRole !== membership.role || isNewlyBlocked) {
        await this.sessions.endAll(tx, id);
      }
      return toUser(changed, newRole);
    });
    // Whoever forgot their password has often tried too many times.
    if (passwordHash !== undefined) await this.attempts.forget(user.email);
    return user;
  }
}

/** Call this after lockMembers, for an admin who will not be one anymore. */
async function refuseLastAdmin(tx: DatabaseTransaction, id: string): Promise<void> {
  const others = await tx.membership.count({
    where: { role: "admin", userId: { not: id }, user: { disabledAt: null } },
  });
  if (others > 0) return;
  throw new ProblemException(
    "conflict",
    "This is the last admin who can log in. Make someone else an admin first.",
  );
}
