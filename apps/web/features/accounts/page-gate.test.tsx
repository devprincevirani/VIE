import type { MeResponse } from "@vie/contracts";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makePageRules } from "../../kit/screens";
import { getJson } from "../../lib/api";
import { AnalysisPage } from "../analyses/analysis-page";
import { ASK_AGAIN_AFTER_MS } from "../analyses/follow-analysis";
import { REPEAT_AFTER_MS } from "../ai-models/use-ai-models";
import { AccountProvider } from "./account-provider";
import { BEN } from "./fake-accounts";
import { fakeCore, refuse } from "./fake-core";
import { PageGate } from "./page-gate";

/** Next.js changes the address, and then draws the page again. */
const router = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  return {
    listeners,
    push: vi.fn(),
    replace: vi.fn((to: string) => {
      history.replaceState(null, "", to);
      for (const listener of listeners) listener();
    }),
  };
});
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const listen = (listener: () => void) => {
    router.listeners.add(listener);
    return () => router.listeners.delete(listener);
  };
  return {
    useRouter: () => router,
    usePathname: () => useSyncExternalStore(listen, () => location.pathname),
  };
});

const LOGGED_OUT: MeResponse = { state: "logged_out" };
const PAGE = "The page";
let core: ReturnType<typeof fakeCore>;

beforeEach(() => {
  vi.useFakeTimers();
  core = fakeCore();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  history.replaceState(null, "", "/");
  router.replace.mockClear();
  localStorage.clear();
});

const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

/** Next.js puts another page in the gate when the address changes. */
function At({ path, children }: { path: string; children: React.ReactNode }) {
  return usePathname() === path ? children : <p>Another page</p>;
}

async function open(path: string, page: React.ReactNode = <p>{PAGE}</p>) {
  history.replaceState(null, "", path);
  render(
    <AccountProvider>
      <PageGate rules={makePageRules()}>
        <At path={location.pathname}>{page}</At>
      </PageGate>
    </AccountProvider>,
  );
  // Before the answer, nothing says which page it is.
  if (path !== "/status") expect(screen.queryByText(PAGE)).toBeNull();
  await wait();
}
const address = () => location.pathname + location.search;

describe("opening a page", () => {
  it("asks once who is logged in, and shows the page", async () => {
    await open("/analyses");
    expect(screen.getByText(PAGE)).toBeTruthy();
    await wait(REPEAT_AFTER_MS * 5);
    expect(core.asked).toEqual(["GET /auth/me"]);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("shows only that it loads until Core answers", async () => {
    core.answers["GET /auth/me"] = () => new Promise(() => undefined);
    await open("/analyses");
    expect(screen.getByText("Loading…")).toBeTruthy();
    expect(screen.queryByText(PAGE)).toBeNull();
  });

  it("goes to the login, which knows the way back", async () => {
    core.me = LOGGED_OUT;
    await open("/compare?ids=a,b");
    expect(address()).toBe("/login?next=%2Fcompare%3Fids%3Da%2Cb");
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it("goes to the setup at the first start", async () => {
    core.me = { state: "setup_needed", needs_vie_password: false };
    await open("/templates");
    expect(address()).toBe("/setup");
  });

  it("leaves the login when the person is already logged in", async () => {
    await open("/login?next=%2Ftemplates");
    expect(address()).toBe("/templates");
  });

  it("never follows a link to another website", async () => {
    await open(`/login?next=${encodeURIComponent("//other.site")}`);
    expect(address()).toBe("/");
  });

  it.each(["/ai-models", "/users", "/templates/new"])("stops a user at %s", async (path) => {
    core.me = { state: "logged_in", user: BEN };
    await open(path);
    expect(screen.getByText("Only an admin can open this page.")).toBeTruthy();
    expect(screen.queryByText(PAGE)).toBeNull();
    expect(address()).toBe(path);
  });

  it("shows the status without an answer and without a login", async () => {
    core.answers = {};
    await open("/status");
    expect(screen.getByText(PAGE)).toBeTruthy();
    core.answers["GET /auth/me"] = () => Response.json(LOGGED_OUT);
    await wait(REPEAT_AFTER_MS);
    expect(screen.getByText(PAGE)).toBeTruthy();
    expect(address()).toBe("/status");
  });

  it("shows the way to Status when VIE does not answer, and not the login", async () => {
    core.answers = {};
    await open("/analyses");
    expect(screen.getByRole("alert").textContent).toContain("VIE cannot be reached.");
    expect(screen.getByRole("link", { name: "Open Status" }).getAttribute("href")).toBe("/status");
    expect(address()).toBe("/analyses");

    core.answers["GET /auth/me"] = () => Response.json(core.me);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await wait();
    expect(screen.getByText(PAGE)).toBeTruthy();
  });

  it("goes on by itself when VIE answers again", async () => {
    core.answers = {};
    await open("/analyses");
    core.answers["GET /auth/me"] = () => Response.json(core.me);
    await wait(REPEAT_AFTER_MS);
    expect(screen.getByText(PAGE)).toBeTruthy();
  });
});

describe("a session that ends while a page is open", () => {
  const ANALYSIS = "0199a3c2-5b1e-7c44-9d0a-3f6e2b7a1c01";

  it("stops the questions of a result, and goes to the login", async () => {
    const question = `GET /analyses/${ANALYSIS}`;
    core.answers[question] = refuse(503, "service_unavailable", "Not now.");
    await open(`/analyses/${ANALYSIS}`, <AnalysisPage id={ANALYSIS} />);
    await wait(ASK_AGAIN_AFTER_MS * 2);
    expect(core.count(question)).toBeGreaterThan(1);
    expect(core.count("GET /auth/me")).toBe(1);

    core.me = LOGGED_OUT;
    core.answers[question] = refuse(401, "unauthorized", "Log in first.");
    await wait(ASK_AGAIN_AFTER_MS);
    expect(address()).toBe(`/login?next=%2Fanalyses%2F${ANALYSIS}`);
    const asked = core.asked.length;
    await wait(ASK_AGAIN_AFTER_MS * 10);
    expect(core.asked).toHaveLength(asked);
  });

  it("asks only once when Core refuses many requests together", async () => {
    core.answers["GET /things"] = refuse(401, "unauthorized", "Log in first.");
    await open("/analyses", <Asks times={5} />);
    core.me = LOGGED_OUT;
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    await wait();
    expect(core.count("GET /auth/me")).toBe(2);
    expect(address()).toBe("/login?next=%2Fanalyses");
  });

  it("stays when Core only refused the request, and does not ask forever", async () => {
    core.answers["GET /things"] = refuse(401, "unauthorized", "This came from another website.");
    await open("/analyses", <Asks times={1} />);
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    await wait(REPEAT_AFTER_MS * 5);
    expect(address()).toBe("/analyses");
    expect(screen.getByRole("button", { name: "Ask" })).toBeTruthy();
    expect(core.count("GET /auth/me")).toBe(2);
  });

  it("keeps the page when nobody can say whether the session ended", async () => {
    core.answers["GET /things"] = refuse(401, "unauthorized", "Log in first.");
    await open("/analyses", <Asks times={1} />);
    core.answers["GET /auth/me"] = refuse(401, "unauthorized", "Not even this one.");
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    await wait(REPEAT_AFTER_MS * 5);
    expect(screen.getByRole("button", { name: "Ask" })).toBeTruthy();
    expect(core.count("GET /auth/me")).toBe(2);
  });

  it("notices a logout and another person in another tab", async () => {
    let started = 0;
    const Counts = () => {
      useEffect(() => {
        started += 1;
      }, []);
      return <p>{PAGE}</p>;
    };
    const otherTab = async (key: string) => {
      fireEvent(window, new StorageEvent("storage", { key }));
      await wait();
    };
    await open("/analyses", <Counts />);
    await otherTab("vie-theme");
    expect(core.count("GET /auth/me")).toBe(1);

    // A new person starts with a new page, and the same one goes on.
    await otherTab("vie-account");
    expect(started).toBe(1);
    core.me = { state: "logged_in", user: BEN };
    await otherTab("vie-account");
    expect(started).toBe(2);

    core.me = LOGGED_OUT;
    await otherTab("vie-account");
    expect(address()).toBe("/login?next=%2Fanalyses");
  });

  it("asks again when the browser brings back an old page", async () => {
    await open("/analyses");
    core.me = LOGGED_OUT;
    const event = Object.assign(new Event("pageshow"), { persisted: true });
    fireEvent(window, event);
    await wait();
    expect(address()).toBe("/login?next=%2Fanalyses");
  });
});

/** Sends some requests at the same time. */
function Asks({ times }: { times: number }) {
  const [answers, setAnswers] = useState(0);
  const everything = { safeParse: (data: unknown) => ({ success: true as const, data }) };
  return (
    <button
      type="button"
      onClick={() => {
        for (let index = 0; index < times; index += 1) {
          getJson("/api/v1/things", everything).catch(() => {
            setAnswers((count) => count + 1);
          });
        }
      }}
    >
      Ask
      {answers > times && "too often"}
    </button>
  );
}

it("knows who the pages are for", () => {
  expect(makePageRules()).toEqual({
    "/ai-models": "for_admins",
    "/templates/new": "for_admins",
    "/users": "for_admins",
    "/status": "without_login",
  });
});
