import type { MeResponse, Problem, ProblemCode } from "@vie/contracts";
import { act } from "@testing-library/react";
import { vi } from "vitest";
import { ANNA } from "./fake-accounts";

// Core for the tests of the login. Each test starts with a new one.

type Answer = () => Response | Promise<Response>;

export function fakeCore(start: MeResponse = { state: "logged_in", user: ANNA }) {
  const core = {
    me: start,
    /** What each address answers, such as "POST /auth/login". Nothing answers at another one. */
    answers: {} as Record<string, Answer>,
    /** Every request, in order. */
    asked: [] as string[],
    bodies: [] as unknown[],
    count: (address: string) => core.asked.filter((one) => one === address).length,
  };
  core.answers["GET /auth/me"] = () => Response.json(core.me);
  vi.stubGlobal("fetch", async (path: string, { method = "GET", body }: RequestInit) => {
    const address = `${method} ${path.replace("/api/v1", "")}`;
    core.asked.push(address);
    if (typeof body === "string") core.bodies.push(JSON.parse(body));
    const answer = core.answers[address];
    if (!answer) throw new TypeError(`Nothing answers ${address}`);
    return answer();
  });
  return core;
}

export function refuse(
  status: number,
  code: ProblemCode,
  detail: string,
  errors?: Problem["errors"],
): Answer {
  const problem: Problem = {
    type: "about:blank",
    title: "Problem",
    status,
    code,
    detail,
    request_id: "test",
    ...(errors && { errors }),
  };
  return () => Response.json(problem, { status });
}

export const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));
