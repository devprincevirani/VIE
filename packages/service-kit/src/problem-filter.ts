import type { ServerResponse } from "node:http";
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from "@nestjs/common";
import {
  PROBLEM_CONTENT_TYPE,
  type Problem,
  type ProblemCode,
  REQUEST_ID_HEADER,
} from "@vie/contracts";
import { PROBLEM_TEXTS, ProblemException } from "./problem-exception.js";

const CODES_BY_STATUS = new Map<number, ProblemCode>([
  [400, "invalid_request"],
  [404, "not_found"],
  [405, "method_not_allowed"],
  [413, "payload_too_large"],
  [415, "unsupported_media_type"],
  [503, "service_unavailable"],
]);

/** Turns every error into the Problem contract. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  readonly #logger = new Logger(ProblemFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<ServerResponse>();
    const problem = toProblem(exception);
    if (problem.status >= 500 && !(exception instanceof ProblemException)) {
      this.#logger.error(exception);
    }

    if (response.headersSent) {
      // Part of the answer has already left, so close the connection to show that it is incomplete.
      if (!response.writableEnded) response.destroy();
      return;
    }

    const requestId = response.getHeader(REQUEST_ID_HEADER);
    const body: Problem = {
      ...problem,
      request_id: typeof requestId === "string" ? requestId : "unknown",
    };
    response.writeHead(problem.status, { "content-type": PROBLEM_CONTENT_TYPE });
    response.end(JSON.stringify(body));
  }
}

function toProblem(exception: unknown): Omit<Problem, "request_id"> {
  if (exception instanceof ProblemException) {
    const { code, errors } = exception;
    return {
      ...describe(code, exception.getStatus(), exception.message),
      ...(errors && { errors }),
    };
  }

  const status = exception instanceof HttpException ? exception.getStatus() : 500;
  const code = CODES_BY_STATUS.get(status);
  if (code) {
    return describe(
      code,
      status,
      isBrokenJson(exception) ? "The body is not valid JSON." : undefined,
    );
  }
  return status >= 400 && status < 500
    ? describe("invalid_request", status)
    : describe("internal_error", 500);
}

function describe(
  code: ProblemCode,
  status: number,
  detail: string = PROBLEM_TEXTS[code].detail,
): Omit<Problem, "request_id"> {
  return { type: "about:blank", title: PROBLEM_TEXTS[code].title, status, code, detail };
}

/** Nest reports a body that cannot be parsed as a 400 caused by the parser's SyntaxError. */
function isBrokenJson(exception: unknown): boolean {
  return exception instanceof HttpException && exception.cause instanceof SyntaxError;
}
