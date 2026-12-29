import type { UserRole } from "@vie/contracts";
import { ProblemException } from "@vie/service-kit";
import { Prisma, type User as UserRow } from "../../generated/prisma/client.js";
import type { DatabaseTransaction } from "../../infrastructure/index.js";

/**
 * Every change of who belongs to an organization, with which role, waits here for the one before it.
 * So there is only one first admin, and always a last one.
 */
export async function lockMembers(tx: DatabaseTransaction, organizationId: string): Promise<void> {
  const name = `members of ${organizationId}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${name}, 0))`;
}

/**
 * The person as they are now, and until the end of this transaction. Checking a password takes a
 * moment, in which an admin can change the password or block the person.
 */
export async function lockPerson(tx: DatabaseTransaction, id: string): Promise<UserRow> {
  await tx.$executeRaw`SELECT FROM users WHERE id = ${id}::uuid FOR NO KEY UPDATE`;
  return tx.user.findUniqueOrThrow({ where: { id } });
}

export async function hasMembers(tx: DatabaseTransaction): Promise<boolean> {
  return (await tx.membership.findFirst({ select: { id: true } })) !== null;
}

export async function addMember(
  tx: DatabaseTransaction,
  organizationId: string,
  { role, ...person }: { name: string; email: string; passwordHash: string; role: UserRole },
): Promise<UserRow> {
  const user = await tx.user.create({ data: person });
  await tx.membership.create({ data: { organizationId, userId: user.id, role } });
  return user;
}

/** Two requests can add the same address at once, so only the unique index knows it for sure. */
export async function refuseTakenEmail<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002" &&
      error.meta?.modelName === "User"
    ) {
      throw new ProblemException("invalid_request", "Some fields are not valid.", [
        { path: "email", message: "Someone with this email address already has an account." },
      ]);
    }
    throw error;
  }
}
