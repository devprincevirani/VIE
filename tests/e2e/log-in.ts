import type { MeResponse, User } from "@vie/contracts";
import type { Page } from "@playwright/test";

export const ADMIN: User = {
  id: "0199a000-0000-7000-8000-0000000000f1",
  email: "anna@example.com",
  name: "Anna Admin",
  role: "admin",
  is_blocked: false,
  created_at: "2026-12-26T10:00:00.000Z",
};

/**
 * Every page first asks who is logged in. This answers for Core, so a test needs no account. When a
 * test also fakes all of Core, call this after it, because the newest answer counts.
 */
export async function logIn(page: Page, user: User = ADMIN): Promise<void> {
  const me: MeResponse = { state: "logged_in", user };
  await page.route("**/api/v1/auth/me", (route) => route.fulfill({ json: me }));
}
