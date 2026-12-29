import type { IncomingMessage, ServerResponse } from "node:http";
import { createParamDecorator, SetMetadata } from "@nestjs/common";
import { REQUEST_ID_HEADER } from "@vie/contracts";
import type { SignedIn, UserContext } from "./request-context.js";

/** Who may use an address. Without a rule, everyone who is logged in. */
export type Access = "public" | "admin";
export const ACCESS = "vie:access";

/** For an address that must work before the login. SignInGuard checks every other address. */
export const Public = () => SetMetadata(ACCESS, "public" satisfies Access);

export const AdminOnly = () => SetMetadata(ACCESS, "admin" satisfies Access);

/** SignInGuard adds the person to the request. */
export type SignedInRequest = IncomingMessage & { signedIn?: SignedIn };

/** Gives a controller the person who is logged in, with the session of this browser. */
export const CurrentSession = createParamDecorator((_data: unknown, context): SignedIn => {
  const { signedIn } = context.switchToHttp().getRequest<SignedInRequest>();
  // Only a mistake in the code can cause this: an address that is public and needs a person.
  if (!signedIn) throw new Error("This address has no person who is logged in");
  return signedIn;
});

/** Gives a controller for whom it works, and because of which request. */
export const CurrentContext = createParamDecorator((_data: unknown, context): UserContext => {
  const http = context.switchToHttp();
  const { signedIn } = http.getRequest<SignedInRequest>();
  if (!signedIn) throw new Error("This address has no person who is logged in");
  const requestId = http.getResponse<ServerResponse>().getHeader(REQUEST_ID_HEADER);
  return {
    organizationId: signedIn.organizationId,
    requestId: String(requestId),
    user: { id: signedIn.user.id, role: signedIn.user.role },
  };
});
