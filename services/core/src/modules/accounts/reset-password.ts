import { createUserRequestSchema } from "@vie/contracts";
import type { Database } from "../../infrastructure/index.js";
import type { PasswordAttempts } from "./password-attempts.js";
import type { Passwords } from "./passwords.js";
import { hasMembers, lockMembers, lockPerson } from "./people.js";
import type { Sessions } from "./sessions.js";
import type { Terminal } from "./terminal.js";

export interface ResetOptions {
  terminal: Terminal;
  database: Database;
  sessions: Sessions;
  passwords: Passwords;
  attempts: PasswordAttempts;
  organizationId: string;
}

const { email: emailSchema, password: passwordSchema } = createUserRequestSchema.shape;

/**
 * Gives a person a new password, for an admin who forgot theirs. Whoever can start this can change
 * the database anyway.
 */
export async function resetPassword(options: ResetOptions): Promise<void> {
  const { terminal, database, sessions, passwords, attempts, organizationId } = options;
  if (!(await database.asOrganization(organizationId, hasMembers))) {
    terminal.say("This VIE has no accounts yet. Open it in your browser to make the first one.");
    return;
  }

  const email = await askUntilValid(terminal, emailSchema, "Email address of the account");
  const member = await database.asOrganization(organizationId, (tx) =>
    tx.membership.findFirst({
      where: { user: { email } },
      include: { user: { omit: { passwordHash: true } } },
    }),
  );
  if (!member) {
    terminal.say(`Nobody here has the email address ${email}. Nothing is changed.`);
    return;
  }
  const { id, name } = member.user;
  const role = member.role === "admin" ? "an admin" : "a user";
  terminal.say(`This is ${name}, ${role}. You do not see the password while you type it.`);

  const passwordHash = await passwords.hash(await askPassword(terminal));
  const wasBlocked = await database.asOrganization(organizationId, async (tx) => {
    await lockMembers(tx, organizationId);
    const { disabledAt } = await lockPerson(tx, id);
    await tx.user.update({ where: { id }, data: { passwordHash, disabledAt: null } });
    await sessions.endAll(tx, id);
    return disabledAt !== null;
  });

  terminal.say(`Done. ${name} has a new password, and is logged out everywhere.`);
  if (wasBlocked) terminal.say(`${name} was blocked, and can log in again now.`);
  if (member.role !== "admin") {
    terminal.say(`${name} is still a user. Only an admin can make someone else an admin.`);
  }
  if (!(await attempts.forget(email))) {
    terminal.say("If VIE says that there were too many attempts, wait 15 minutes.");
  }
}

async function askPassword(terminal: Terminal): Promise<string> {
  for (;;) {
    const password = await askUntilValid(terminal, passwordSchema, "New password", true);
    if ((await terminal.ask("The same password again", { isSecret: true })) === password) {
      return password;
    }
    terminal.say("These two are not the same. Try again.");
  }
}

async function askUntilValid(
  terminal: Terminal,
  schema: typeof emailSchema | typeof passwordSchema,
  question: string,
  isSecret = false,
): Promise<string> {
  for (;;) {
    const result = schema.safeParse(await terminal.ask(question, { isSecret }));
    if (result.success) return result.data;
    // Says only which rule is broken, never what the person typed.
    terminal.say(result.error.issues[0]?.message ?? "This is not valid.");
  }
}
