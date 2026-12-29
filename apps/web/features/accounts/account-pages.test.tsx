import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountContext } from "./account";
import { ANNA, AsUser, BEN } from "./fake-accounts";
import { fakeCore, refuse, settle } from "./fake-core";
import { LoginPage } from "./login-page";
import { PasswordPage } from "./password-page";
import { SetupPage } from "./setup-page";

const PASSWORD = "a made-up password";
const enter = vi.fn();
const askAgain = vi.fn(() => Promise.resolve());
let core: ReturnType<typeof fakeCore>;

beforeEach(() => {
  core = fakeCore({ state: "logged_out" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  enter.mockClear();
  askAgain.mockClear();
});

const open = (page: React.ReactNode) =>
  render(
    <AccountContext value={{ me: core.me, problem: null, askAgain, enter }}>{page}</AccountContext>,
  );
const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
const fill = (values: Record<string, string>) => {
  for (const [name, value] of Object.entries(values)) {
    fireEvent.change(field(name), { target: { value } });
  }
};
const press = (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
};
/** What a screen reader reads after the name of the field. */
const errorAt = (name: string) => {
  const [id] = field(name).getAttribute("aria-describedby")?.split(" ") ?? [];
  return document.getElementById(id ?? "")?.textContent;
};

describe("the login", () => {
  const fillLogin = () => {
    fill({ "Email address": " Anna@Example.com ", Password: PASSWORD });
  };

  it("logs in", async () => {
    core.answers["POST /auth/login"] = () => Response.json(ANNA);
    open(<LoginPage />);
    expect(screen.getByText("Forgot your password? Ask an admin for a new one.")).toBeTruthy();
    fillLogin();
    press("Log in");
    // A second press while it sends does nothing.
    press("Logging in…");
    fireEvent.submit(screen.getByRole("form"));
    await settle();
    expect(core.bodies).toEqual([{ email: "anna@example.com", password: PASSWORD }]);
    expect(enter).toHaveBeenCalledWith(ANNA);
  });

  it("lets a password manager fill it in", () => {
    open(<LoginPage />);
    expect(field("Email address")).toMatchObject({ type: "email", autocomplete: "username" });
    expect(field("Password")).toMatchObject({
      type: "password",
      autocomplete: "current-password",
    });
    // Without scripts the browser would send the form itself, and "get" puts it in the address.
    expect(screen.getByRole<HTMLFormElement>("form").method).toBe("post");
  });

  it("checks the fields first, and the keyboard goes to the first wrong one", () => {
    open(<LoginPage />);
    press("Log in");
    expect(errorAt("Email address")).toBe("Type an email address, such as anna@example.com.");
    expect(errorAt("Password")).toBe("Type the password.");
    expect(document.activeElement).toBe(field("Email address"));
    expect(field("Password").getAttribute("aria-invalid")).toBe("true");
    expect(core.asked).toEqual([]);
  });

  it.each([
    [401, "unauthorized", "The email address or the password is wrong."],
    [403, "forbidden", "An admin blocked your account. Ask them to unblock it."],
    [429, "too_many_requests", "Too many tries. Wait 15 minutes, then try again."],
  ] as const)("says why it did not work: %s", async (status, code, detail) => {
    core.answers["POST /auth/login"] = refuse(status, code, detail);
    open(<LoginPage />);
    fillLogin();
    press("Log in");
    await settle();
    const [alert] = screen.getAllByRole("alert");
    expect(alert?.textContent).toBe(detail);
    // What the person typed stays, and they can try again.
    expect(field("Password").value).toBe(PASSWORD);
    core.answers["POST /auth/login"] = () => Response.json(ANNA);
    press("Log in");
    await settle();
    expect(alert?.textContent).toBe("");
    expect(enter).toHaveBeenCalledWith(ANNA);
  });

  it("says when VIE does not answer", async () => {
    open(<LoginPage />);
    fillLogin();
    press("Log in");
    await settle();
    expect(screen.getByRole("alert").textContent).toMatch(/^VIE cannot be reached/);
  });

  it("shows the password on request, and hides it before it is sent", async () => {
    open(<LoginPage />);
    fillLogin();
    press("Show password");
    expect(field("Password").type).toBe("text");
    press("Hide password");
    expect(field("Password").type).toBe("password");
    press("Show password");
    press("Log in");
    expect(field("Password").type).toBe("password");
    await settle();
  });
});

describe("the setup", () => {
  const fillSetup = () => {
    fill({ Name: "Anna", "Email address": ANNA.email, Password: PASSWORD });
  };

  it("makes the first account, and logs in", async () => {
    core.answers["POST /auth/setup"] = () => Response.json(ANNA, { status: 201 });
    open(<SetupPage />);
    fill({ Name: "Anna", "Email address": ANNA.email, Password: "short" });
    press("Make the account");
    expect(errorAt("Password")).toBe("Use at least 10 characters.");
    expect(document.activeElement).toBe(field("Password"));

    fillSetup();
    press("Make the account");
    await settle();
    expect(core.bodies).toEqual([{ name: "Anna", email: ANNA.email, password: PASSWORD }]);
    expect(enter).toHaveBeenCalledWith(ANNA);
    expect(field("Name").autocomplete).toBe("name");
    expect(field("Password").autocomplete).toBe("new-password");
  });

  it("asks for the VIE password on the internet, and shows when it is wrong", async () => {
    core.me = { state: "setup_needed", needs_vie_password: true };
    const errors = [{ path: "vie_password", message: "This is not the VIE password." }];
    const detail = "Some fields are not valid.";
    core.answers["POST /auth/setup"] = refuse(400, "invalid_request", detail, errors);
    open(<SetupPage />);
    fillSetup();
    fill({ "VIE password": "a wrong one" });
    press("Make the account");
    await settle();
    expect(core.bodies).toMatchObject([{ vie_password: "a wrong one", password: PASSWORD }]);
    expect(errorAt("VIE password")).toBe("This is not the VIE password.");
    expect(document.activeElement).toBe(field("VIE password"));
    // The browser must not save it as the password of the new account.
    expect(field("VIE password")).toMatchObject({ type: "password", autocomplete: "off" });
    expect(enter).not.toHaveBeenCalled();
  });

  it("asks again who is there when someone else was faster", async () => {
    core.answers["POST /auth/setup"] = refuse(409, "conflict", "There is already an account.");
    open(<SetupPage />);
    fillSetup();
    press("Make the account");
    await settle();
    expect(screen.getByRole("alert").textContent).toBe("There is already an account.");
    expect(askAgain).toHaveBeenCalledOnce();
    expect(enter).not.toHaveBeenCalled();
  });
});

describe("the own password", () => {
  const change = async () => {
    fill({ "Current password": PASSWORD, "New password": "another made-up password" });
    press("Change password");
    await settle();
  };

  it("changes, and the fields are empty again", async () => {
    core.answers["POST /auth/password"] = () => new Response(null, { status: 204 });
    const { container } = render(<PasswordPage />, { wrapper: AsUser });
    expect(container.querySelector<HTMLInputElement>("[autocomplete=username]")?.value).toBe(
      BEN.email,
    );
    expect(screen.getByRole("button", { name: "Show password: Current password" })).toBeTruthy();
    await change();
    expect(core.bodies).toEqual([
      { current_password: PASSWORD, new_password: "another made-up password" },
    ]);
    expect(screen.getByRole("status").textContent).toMatch(/^Your password is changed/);
    expect(field("Current password").value).toBe("");
    expect(field("New password").value).toBe("");
  });

  it("says at the field that the current one is wrong", async () => {
    core.answers["POST /auth/password"] = refuse(400, "invalid_request", "Not valid.", [
      { path: "current_password", message: "This is not your password." },
    ]);
    render(<PasswordPage />, { wrapper: AsUser });
    await change();
    expect(errorAt("Current password")).toBe("This is not your password.");
    expect(document.activeElement).toBe(field("Current password"));
    expect(screen.getByRole("status").textContent).toBe("");
    // It is said once, at the field.
    expect(screen.getByRole("alert").textContent).toBe("");
  });
});
