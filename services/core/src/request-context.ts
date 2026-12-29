import type { User, UserRole } from "@vie/contracts";

/** For whom something happens, and because of which request. */
export interface RequestContext {
  organizationId: string;
  requestId: string;
}

/** The same for a request of a person who is logged in. A worker has no person. */
export interface UserContext extends RequestContext {
  user: { id: string; role: UserRole };
}

/** A person who is logged in, and in which browser. */
export interface SignedIn {
  sessionId: string;
  organizationId: string;
  user: User;
}

/** The only organization until M4 adds more. Everyone who has an account belongs to it. */
export const TEST_ORGANIZATION_ID = "0199a000-0000-7000-8000-000000000001";
