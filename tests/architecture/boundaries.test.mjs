// Runs the real boundary rules on small example files that break them on purpose.
import { fileURLToPath } from "node:url";
import { cruise } from "dependency-cruiser";
import extractTSConfig from "dependency-cruiser/config-utl/extract-ts-config";
import { beforeAll, describe, expect, it } from "vitest";
import config from "../../.dependency-cruiser.cjs";

const fixtures = fileURLToPath(new URL("./fixtures", import.meta.url));
const tsConfigPath = fileURLToPath(new URL("../../tsconfig.base.json", import.meta.url));

/** @type {string[]} Each entry is "rule: file". */
let found;

beforeAll(async () => {
  const { doNotFollow, exclude, tsPreCompilationDeps, enhancedResolveOptions } = config.options;
  const { output } = await cruise(
    ["apps", "packages", "services"],
    {
      doNotFollow,
      exclude,
      tsPreCompilationDeps,
      baseDir: fixtures,
      validate: true,
      ruleSet: { forbidden: config.forbidden },
    },
    enhancedResolveOptions,
    { tsConfig: extractTSConfig(tsConfigPath) },
  );
  found = output.summary.violations.map(({ rule, from }) => `${rule.name}: ${from}`);
});

describe("boundary rules", () => {
  it.each([
    ["no-imports-between-services", "services/core/src/uses-image.ts"],
    ["web-uses-only-contracts", "apps/web/uses-server.tsx"],
    ["shared-parts-know-no-page", "apps/web/ui/uses-app.ts"],
    ["shared-parts-know-no-page", "apps/web/ui/uses-feature.ts"],
    ["shared-parts-know-no-page", "apps/web/ui/uses-kit.ts"],
    ["shared-parts-know-no-page", "apps/web/ui/uses-screen.ts"],
    ["blocks-know-no-feature", "apps/web/kit/uses-app.ts"],
    ["blocks-know-no-feature", "apps/web/kit/uses-feature.ts"],
    ["packages-do-not-use-services", "packages/observability/src/uses-core.ts"],
    ["contracts-stay-small", "packages/contracts/src/uses-node.ts"],
    ["modules-use-public-functions", "services/core/src/modules/analyses/bad.ts"],
    ["rules-stay-pure", "services/core/src/modules/analyses/rules/uses-database.ts"],
    ["rules-stay-pure", "services/core/src/modules/analyses/rules/uses-framework.ts"],
    [
      "use-cases-do-not-use-entry-points",
      "services/core/src/modules/analyses/use-cases/uses-controller.ts",
    ],
    ["provider-libraries-only-in-adapters", "services/core/src/calls-gemini.ts"],
    ["queue-library-only-in-infrastructure", "services/core/src/uses-queue.ts"],
    ["no-circular-imports", "packages/observability/src/circle-a.ts"],
    ["no-missing-imports", "services/core/src/missing.ts"],
  ])("%s catches a violation", (rule, file) => {
    expect(found).toContain(`${rule}: ${file}`);
  });

  it("has an example for every rule", () => {
    const tested = new Set(found.map((entry) => entry.split(":")[0]));
    expect([...tested].sort()).toEqual(config.forbidden.map((rule) => rule.name).sort());
  });

  it("allows what each place is meant to use", () => {
    const allowed = found.filter(
      (entry) => entry.includes("/good.") && !entry.startsWith("no-missing-imports"),
    );
    expect(allowed).toEqual([]);
  });
});
