import { z } from "zod";

/** An admin may do everything. A user analyzes photos, and sees only their own. */
export const userRoleSchema = z.enum(["admin", "user"]);
export type UserRole = z.infer<typeof userRoleSchema>;

export const MIN_PASSWORD_LENGTH = 10;

const personName = z
  .string()
  .trim()
  .min(1, "Type a name.")
  .max(60, "Use at most 60 characters.")
  // Two names that look the same would only confuse people.
  .regex(/^[^\p{C}]*$/u, "The name has an invisible character. Type it again.");
/** Always in small letters, so "Anna@" and "anna@" are the same person. */
const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Use at most 254 characters.")
  .pipe(z.email("Type an email address, such as anna@example.com."));
const newPassword = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters.`)
  .max(200, "Use at most 200 characters.");
/** A password that exists. It says nothing about the rules for a new one. */
const givenPassword = z.string().min(1, "Type the password.").max(200, "This is too long.");

/** A person who can log in. It never has the password. */
export const userSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  name: z.string(),
  role: userRoleSchema,
  /** A blocked person cannot log in. Their photos and results stay. */
  is_blocked: z.boolean(),
  created_at: z.iso.datetime(),
});
export type User = z.infer<typeof userSchema>;

/** Answer of GET /api/v1/auth/me. Everybody may ask, so the web app knows which page to open. */
export const meResponseSchema = z.discriminatedUnion("state", [
  /** Nobody has an account yet. The first person makes the account of the admin. */
  z.object({
    state: z.literal("setup_needed"),
    /** True for a VIE on the internet, so a stranger cannot make that account first. */
    needs_vie_password: z.boolean(),
  }),
  z.object({ state: z.literal("logged_out") }),
  z.object({ state: z.literal("logged_in"), user: userSchema }),
]);
export type MeResponse = z.infer<typeof meResponseSchema>;

/**
 * Body of POST /api/v1/auth/setup. Works only while nobody has an account. Also logs in. When
 * "needs_vie_password" is true, a wrong or missing one gives an error at "vie_password".
 */
export const setupRequestSchema = z.object({
  vie_password: z.string().max(200, "This is too long.").optional(),
  name: personName,
  email,
  password: newPassword,
});
export type SetupRequest = z.infer<typeof setupRequestSchema>;

/** Body of POST /api/v1/auth/login. The answer is the person, and a cookie. */
export const loginRequestSchema = z.object({ email, password: givenPassword });
export type LoginRequest = z.infer<typeof loginRequestSchema>;

/** Body of POST /api/v1/auth/password. Every other browser of this person is logged out. */
export const changePasswordRequestSchema = z.object({
  current_password: givenPassword,
  new_password: newPassword,
});
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

/** Answer of GET /api/v1/users, in the order of the names. */
export const usersResponseSchema = z.object({ items: z.array(userSchema) });
export type UsersResponse = z.infer<typeof usersResponseSchema>;

/** Body of POST /api/v1/users. An address that exists gives an error at "email". */
export const createUserRequestSchema = z.object({
  name: personName,
  email,
  role: userRoleSchema,
  password: newPassword,
});
export type CreateUserRequest = z.infer<typeof createUserRequestSchema>;

/**
 * Body of PATCH /api/v1/users/:id. Leave out what stays the same. A new password, another role and a
 * block log this person out everywhere.
 */
export const changeUserRequestSchema = z
  .object({
    name: personName,
    role: userRoleSchema,
    password: newPassword,
    is_blocked: z.boolean(),
  })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, "Say what to change.");
export type ChangeUserRequest = z.infer<typeof changeUserRequestSchema>;
