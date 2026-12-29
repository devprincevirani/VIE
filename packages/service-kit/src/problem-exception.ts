import { HttpException } from "@nestjs/common";
import type { Problem, ProblemCode } from "@vie/contracts";

export type FieldError = NonNullable<Problem["errors"]>[number];

interface ProblemText {
  status: number;
  title: string;
  detail: string;
}

export const PROBLEM_TEXTS: Record<ProblemCode, ProblemText> = {
  invalid_request: {
    status: 400,
    title: "Invalid request",
    detail: "The request is not valid.",
  },
  unauthorized: {
    status: 401,
    title: "Not allowed",
    detail: "The request has no valid key or link.",
  },
  forbidden: {
    status: 403,
    title: "Only for an admin",
    detail: "Only an admin can do this.",
  },
  not_found: {
    status: 404,
    title: "Not found",
    detail: "There is nothing at this address for this method.",
  },
  conflict: {
    status: 409,
    title: "Conflict",
    detail: "This is not possible in the current state.",
  },
  payload_too_large: {
    status: 413,
    title: "Payload too large",
    detail: "The request body is too large.",
  },
  unsupported_media_type: {
    status: 415,
    title: "Unsupported media type",
    detail: "The request body is in a format that is not supported.",
  },
  too_many_requests: {
    status: 429,
    title: "Too many attempts",
    detail: "There were too many attempts. Wait 15 minutes and try again.",
  },
  service_unavailable: {
    status: 503,
    title: "Service unavailable",
    detail: "The service cannot answer right now. Try again later.",
  },
  internal_error: {
    status: 500,
    title: "Internal error",
    detail: "Something went wrong on our side. Contact support and include the request ID.",
  },
};

/** The only exception whose text reaches the customer. Others get the standard text for their status. */
export class ProblemException extends HttpException {
  constructor(
    readonly code: ProblemCode,
    detail: string = PROBLEM_TEXTS[code].detail,
    readonly errors?: FieldError[],
  ) {
    super(detail, PROBLEM_TEXTS[code].status);
  }
}
