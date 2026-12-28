import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createParamDecorator } from "@nestjs/common";
import { REQUEST_ID_HEADER } from "@vie/contracts";

const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/;

/** Keeps the caller's request ID if it is safe to log, or creates one, and puts it on the response. */
export function assignRequestId(request: IncomingMessage, response: ServerResponse): string {
  const received = request.headers[REQUEST_ID_HEADER];
  const requestId =
    typeof received === "string" && SAFE_REQUEST_ID.test(received) ? received : randomUUID();
  response.setHeader(REQUEST_ID_HEADER, requestId);
  return requestId;
}

/** Gives a controller the ID of the current request. */
export const RequestId = createParamDecorator((_data: unknown, context) =>
  context.switchToHttp().getResponse<ServerResponse>().getHeader(REQUEST_ID_HEADER),
);
