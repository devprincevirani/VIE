import { randomUUID } from "node:crypto";
import type { User, UserRole } from "@vie/contracts";
import { Database } from "./infrastructure/index.js";
import { Sessions } from "./modules/accounts/index.js";
import { TEST_ORGANIZATION_ID } from "./request-context.js";
import type { RunningCore } from "./test-support.js";

export interface TestPerson {
  id: string;
  email: string;
  role: UserRole;
  /** For the header "cookie" of a request. */
  cookie: string;
}

/** Adds a person to the database and logs them in, without the login page and without a password. */
export async function addPerson(
  { app }: RunningCore,
  role: User["role"] = "admin",
  organizationId = TEST_ORGANIZATION_ID,
): Promise<TestPerson> {
  const sessions = app.get(Sessions, { strict: false });
  const email = `${role}-${randomUUID()}@example.com`;
  return app.get(Database, { strict: false }).asOrganization(organizationId, async (tx) => {
    // This may be the first test that needs the organization.
    await tx.organization.createMany({
      data: { id: organizationId, name: "Test organization", kind: "internal" },
      skipDuplicates: true,
    });
    const { id } = await tx.user.create({
      data: { email, name: `Test ${role}`, passwordHash: "nobody can log in with this" },
    });
    await tx.membership.create({ data: { organizationId, userId: id, role } });
    const token = await sessions.start(tx, { userId: id, organizationId });
    return { id, email, role, cookie: `vie_session=${token}` };
  });
}
