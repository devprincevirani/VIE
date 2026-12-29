import type { User } from "@vie/contracts";
import { type Account, AccountContext } from "./account";

// Made-up people for the tests of every page that looks at who is logged in.

export const ANNA: User = {
  id: "0199a000-0000-7000-8000-0000000000f1",
  email: "anna@example.com",
  name: "Anna",
  role: "admin",
  is_blocked: false,
  created_at: "2026-12-26T10:00:00.000Z",
};
export const BEN: User = {
  ...ANNA,
  id: "0199a000-0000-7000-8000-0000000000f2",
  email: "ben@example.com",
  name: "Ben",
  role: "user",
};

const accountOf = (user: User): Account => ({
  me: { state: "logged_in", user },
  problem: null,
  askAgain: () => Promise.resolve(),
  enter: () => undefined,
});
const asAnna = accountOf(ANNA);
const asBen = accountOf(BEN);

/** Give it to `render` as the wrapper, for a page that an admin opened. */
export const AsAdmin = ({ children }: { children: React.ReactNode }) => (
  <AccountContext value={asAnna}>{children}</AccountContext>
);
export const AsUser = ({ children }: { children: React.ReactNode }) => (
  <AccountContext value={asBen}>{children}</AccountContext>
);
