import { createHmac, timingSafeEqual } from "node:crypto";
import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
} from "@nestjs/common";
import {
  INTERNAL_TOKEN_HEADER,
  type Problem,
  problemSchema,
  REQUEST_ID_HEADER,
  type ServiceName,
  serviceNameSchema,
} from "@vie/contracts";
import { ProblemException } from "@vie/service-kit";
import { z } from "zod";
import { timeLimit } from "./time-limits.js";

const TOKEN_LIFETIME_MS = 60_000;

/** Who called, and for which organization. */
export interface Caller {
  from: ServiceName;
  organizationId: string;
}

const tokenSchema = z.object({
  from: serviceNameSchema,
  to: serviceNameSchema,
  organization_id: z.uuid(),
  expires_at: z.number(),
});

const withSignature = (secret: string, body: string): string =>
  `${body}.${createHmac("sha256", secret).update(`internal-token.${body}`).digest("base64url")}`;

export function signInternalToken(
  secret: string,
  { from, to, organizationId }: Caller & { to: ServiceName },
): string {
  const content = {
    from,
    to,
    organization_id: organizationId,
    expires_at: Date.now() + TOKEN_LIFETIME_MS,
  } satisfies z.infer<typeof tokenSchema>;
  return withSignature(secret, Buffer.from(JSON.stringify(content)).toString("base64url"));
}

/** Returns null for a token that is wrong, too old or meant for another service. */
export function verifyInternalToken(secret: string, token: string, to: ServiceName): Caller | null {
  const [body = ""] = token.split(".", 1);
  const given = Buffer.from(token);
  const expected = Buffer.from(withSignature(secret, body));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const content = tokenSchema.safeParse(parseJson(Buffer.from(body, "base64url").toString())).data;
  if (content?.to !== to || content.expires_at < Date.now()) return null;
  return { from: content.from, organizationId: content.organization_id };
}

interface InternalRequest {
  headers: Record<string, string | string[] | undefined>;
  internalCaller?: Caller;
}

/** Lets only other VIE services through. Use it on every controller under /internal. */
export function createInternalGuard(service: ServiceName, secret: string): CanActivate {
  @Injectable()
  class InternalGuard implements CanActivate {
    canActivate(context: ExecutionContext): boolean {
      const request = context.switchToHttp().getRequest<InternalRequest>();
      const token = request.headers[INTERNAL_TOKEN_HEADER];
      const caller = typeof token === "string" ? verifyInternalToken(secret, token, service) : null;
      if (!caller) {
        throw new ProblemException("unauthorized", "This address is only for other VIE services.");
      }
      request.internalCaller = caller;
      return true;
    }
  }
  return new InternalGuard();
}

/** The caller that the guard accepted. */
export const InternalCaller = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const { internalCaller } = context.switchToHttp().getRequest<InternalRequest>();
  if (!internalCaller) throw new Error("This route needs createInternalGuard");
  return internalCaller;
});

/**
 * The other service answered with an error, or in a wrong format (then status is below 400), or did
 * not answer (then status is null). problem is null if the answer does not explain itself.
 */
export class InternalCallError extends Error {
  constructor(
    readonly service: ServiceName,
    readonly status: number | null,
    readonly problem: Problem | null,
    options?: ErrorOptions,
  ) {
    const what =
      status === null
        ? "did not answer"
        : `answered ${status}${status < 400 ? " in a wrong format" : ""}`;
    super(`${service} ${what}`, options);
  }
}

export interface InternalClientOptions {
  from: ServiceName;
  to: ServiceName;
  baseUrl: string;
  secret: string;
  timeoutMs?: number;
}

export interface InternalRequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  organizationId: string;
  requestId: string;
  body?: unknown;
  /** For a call that takes longer than others. */
  timeoutMs?: number;
}

/** Calls another VIE service, for one organization. */
export class InternalClient {
  constructor(private readonly options: InternalClientOptions) {}

  /** path is what comes after /internal/v1. */
  async request<T>(
    schema: z.ZodType<T>,
    path: string,
    {
      method = "GET",
      organizationId,
      requestId,
      body,
      timeoutMs = this.options.timeoutMs ?? timeLimit(5_000),
    }: InternalRequestOptions,
  ): Promise<T> {
    const { from, to, baseUrl, secret } = this.options;
    let response: Response;
    let text: string;
    try {
      response = await fetch(new URL(`/internal/v1${path}`, baseUrl), {
        method,
        headers: {
          [INTERNAL_TOKEN_HEADER]: signInternalToken(secret, { from, to, organizationId }),
          [REQUEST_ID_HEADER]: requestId,
          ...(body !== undefined && { "content-type": "application/json" }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
      });
      text = await response.text();
    } catch (error) {
      throw new InternalCallError(to, null, null, { cause: error });
    }

    const answer = parseJson(text);
    if (!response.ok) {
      throw new InternalCallError(
        to,
        response.status,
        problemSchema.safeParse(answer).data ?? null,
      );
    }
    const { data, error } = schema.safeParse(answer);
    if (error) throw new InternalCallError(to, response.status, null, { cause: error });
    return data;
  }
}

/** Undefined if the text is empty, as in an answer 204, or is not JSON. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}
