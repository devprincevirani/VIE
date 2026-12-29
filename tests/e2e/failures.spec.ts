import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

// Nobody logs in here, and nothing is faked. The page "Status" must also help when Core cannot look
// up who is logged in, because PostgreSQL stopped.
// Works only on VIE's own containers from docker-compose.yml.
const compose = (...args: string[]) =>
  execFileSync("docker", ["compose", ...args], { stdio: "pipe" });

test.describe.configure({ mode: "serial" });
test.afterAll(() => compose("up", "--detach", "--wait"));

for (const { service, name } of [
  { service: "redis", name: "Redis" },
  { service: "postgres", name: "PostgreSQL" },
]) {
  test(`shows when ${name} stops, and recovers when it returns`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto("/status");
    await expect(page.getByRole("heading", { name: "Everything is working" })).toBeVisible();

    const checkNow = page.getByRole("button", { name: "Check now" });
    compose("stop", "--timeout", "5", service);
    await checkNow.click();
    await expect(page.getByRole("heading", { name: `${name} is not working` })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("pnpm infra:up")).toBeVisible();

    compose("up", "--detach", "--wait", service);
    // VIE needs a few seconds to connect again.
    await expect(async () => {
      await checkNow.click();
      await expect(page.getByRole("heading", { name: "Everything is working" })).toBeVisible({
        timeout: 2_000,
      });
    }).toPass({ timeout: 20_000 });
  });
}
