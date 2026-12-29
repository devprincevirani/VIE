import { describe, expect, it } from "vitest";
import { ANNA, BEN } from "./fake-accounts";
import { addressFor, decide, safePath } from "./where-to-go";

const SETUP_NEEDED = { state: "setup_needed", needs_vie_password: false } as const;

describe("the address after the login", () => {
  it.each([
    "/",
    "/analyses",
    "/analyses/0199a3c2-5b1e-7c44-9d0a-3f6e2b7a1c01",
    "/compare?ids=a,b&x=1",
    "/?template=1#ai",
    "/results/caf%C3%A9",
    "/loginhelp",
  ])("can be %s", (path) => {
    expect(safePath(path)).toBe(path);
  });

  it.each([
    ["nothing", null],
    ["an empty text", ""],
    ["another website", "https://other.site/analyses"],
    ["another website without its protocol", "//other.site"],
    ["three slashes", "///other.site"],
    ["a backslash, which a browser reads as a slash", "/\\other.site"],
    ["a backslash further on", "/a\\..\\\\other.site"],
    ["two backslashes", "\\\\other.site"],
    ["an encoded slash", "/%2Fother.site"],
    ["an encoded slash in small letters", "/%2fother.site"],
    ["an encoded backslash", "/%5Cother.site"],
    ["a tab, which a browser leaves out", "/\t/other.site"],
    ["a line end", "/\n/other.site"],
    ["an encoded line end", "/%0A/other.site"],
    ["a null character", "/\0/other.site"],
    ["dots that disappear", "/.//other.site"],
    ["a folder that disappears", "/a/..//other.site"],
    ["encoded dots that disappear", "/%2E//other.site"],
    ["a script", "javascript:alert(1)"],
    ["a space first", " //other.site"],
    ["a path without a slash", "analyses"],
    ["a wrong code", "/%E0%A4%A"],
    ["the login itself", "/login"],
    ["the login with its own next", "/login?next=/analyses"],
    ["the login with a slash", "/login/"],
    ["the encoded login", "/%6Cogin"],
    ["the login after dots", "/a/../login"],
    ["the setup", "/setup"],
  ])("is the start for %s", (_what, next) => {
    expect(safePath(next)).toBe("/");
  });
});

describe("what a person gets", () => {
  const loggedIn = (user: typeof ANNA) => ({ state: "logged_in", user }) as const;

  it.each([
    ["waits until Core says who it is", null, "/", undefined, "wait"],
    ["waits on the login too", null, "/login", undefined, "wait"],
    ["shows the status at once", null, "/status", "without_login", "page"],
    ["makes the first account", SETUP_NEEDED, "/", undefined, "go_to_setup"],
    ["has no login yet", SETUP_NEEDED, "/login", undefined, "go_to_setup"],
    ["shows the setup", SETUP_NEEDED, "/setup", undefined, "page"],
    ["asks for the login", { state: "logged_out" }, "/analyses", undefined, "go_to_login"],
    ["shows the login", { state: "logged_out" }, "/login", undefined, "page"],
    ["ends the setup", { state: "logged_out" }, "/setup", undefined, "go_to_login"],
    ["shows the status", { state: "logged_out" }, "/status", "without_login", "page"],
    ["leaves the login", loggedIn(BEN), "/login", undefined, "go_to_next"],
    ["leaves the setup", loggedIn(ANNA), "/setup", undefined, "go_to_next"],
    ["shows a page", loggedIn(BEN), "/analyses", undefined, "page"],
    ["shows an admin everything", loggedIn(ANNA), "/users", "for_admins", "page"],
    ["stops a user", loggedIn(BEN), "/users", "for_admins", "admin_notice"],
  ] as const)("%s", (_what, me, path, rule, expected) => {
    expect(decide(me, path, rule)).toBe(expected);
  });

  it("comes back to the whole address", () => {
    const from = { pathname: "/compare", search: "?ids=a,b", hash: "#top" };
    const login = addressFor("go_to_login", from);
    expect(login).toBe("/login?next=%2Fcompare%3Fids%3Da%2Cb%23top");
    const { pathname, search, hash } = new URL(login, "https://vie.example");
    expect(addressFor("go_to_next", { pathname, search, hash })).toBe("/compare?ids=a,b#top");
  });

  it("does not come back to the setup", () => {
    expect(addressFor("go_to_login", { pathname: "/setup", search: "", hash: "" })).toBe("/login");
  });
});
