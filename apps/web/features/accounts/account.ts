import type { MeResponse, User, UserRole } from "@vie/contracts";
import { createContext, use } from "react";

export interface Account {
  /** null until Core answered. */
  me: MeResponse | null;
  /** Why nobody knows yet who is logged in. */
  problem: string | null;
  askAgain: () => Promise<void>;
  /** After a login: Core already said who it is. */
  enter: (user: User) => void;
}

/** Without a provider nobody is logged in, so a part never shows too much. */
export const AccountContext = createContext<Account>({
  me: null,
  problem: null,
  askAgain: () => Promise.resolve(),
  enter: () => undefined,
});

export const useAccount = (): Account => use(AccountContext);

/** The person who is logged in, or null. */
export function useUser(): User | null {
  const { me } = useAccount();
  return me?.state === "logged_in" ? me.user : null;
}

/** Only hides what a user cannot do. Core checks every request itself. */
export const useIsAdmin = (): boolean => useUser()?.role === "admin";

export const ROLE_NAMES: Record<UserRole, string> = { admin: "Admin", user: "User" };

/** Where the browser keeps something of one person, so the next person here does not get it. */
export const ownKey = (name: string, user: User | null): string =>
  user === null ? name : `${name}-${user.id}`;
