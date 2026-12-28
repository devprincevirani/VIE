import { type Problem, PROBLEM_CONTENT_TYPE } from "@vie/contracts";

const SENT_ON = ["content-type", "content-length", "x-request-id"];
/** These describe one connection, so they are not for the browser. */
const NOT_SENT_BACK = ["connection", "keep-alive", "transfer-encoding"];

/**
 * Passes a signed link on to the Image service, without keeping the photo in memory. A rewrite in
 * next.config.ts can do this too, but then Next.js prints the whole link when something fails.
 */
async function passOn(request: Request): Promise<Response> {
  const { pathname, search } = new URL(request.url);
  const headers = new Headers();
  for (const name of SENT_ON) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  // TypeScript's list for browsers does not know "duplex", which Node.js needs to send a stream.
  const options: RequestInit & { duplex: "half" } = {
    method: request.method,
    headers,
    body: request.body,
    duplex: "half",
    cache: "no-store",
    signal: request.signal,
  };
  try {
    const answer = await fetch(`${process.env.IMAGE_ADDRESS}${pathname}${search}`, options);
    const answerHeaders = new Headers(answer.headers);
    for (const name of NOT_SENT_BACK) answerHeaders.delete(name);
    return new Response(answer.body, { status: answer.status, headers: answerHeaders });
  } catch {
    const problem: Problem = {
      type: "about:blank",
      title: "Service unavailable",
      status: 503,
      code: "service_unavailable",
      detail: "Photos are not available right now. Open Status to see what to do.",
      request_id: request.headers.get("x-request-id") ?? crypto.randomUUID(),
    };
    return Response.json(problem, {
      status: 503,
      headers: { "content-type": PROBLEM_CONTENT_TYPE },
    });
  }
}

export { passOn as GET, passOn as PUT };
