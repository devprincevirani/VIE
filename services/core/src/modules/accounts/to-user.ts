import type { User, UserRole } from "@vie/contracts";
import type { User as UserRow } from "../../generated/prisma/client.js";

/** What the web app may know about a person. Never add the hash of the password. */
export function toUser(row: Omit<UserRow, "passwordHash">, role: UserRole): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role,
    is_blocked: row.disabledAt !== null,
    created_at: row.createdAt.toISOString(),
  };
}
