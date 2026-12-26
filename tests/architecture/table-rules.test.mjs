// Runs the real table rules on small examples that break them on purpose.
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { expect, it } from "vitest";
import { createTableRules } from "./table-rules.mjs";

const eslint = new ESLint({
  cwd: fileURLToPath(new URL("../../", import.meta.url)),
  overrideConfigFile: true,
  overrideConfig: [
    { files: ["**/*.ts"], languageOptions: { parser: tseslint.parser } },
    ...createTableRules(),
  ],
});

async function countProblems(file, code) {
  const [result] = await eslint.lintText(code, { filePath: `services/${file}` });
  return result.messages.filter(({ ruleId }) => ruleId === "no-restricted-syntax").length;
}

it.each([
  ["another module's table", "tx.analysis.findMany({});"],
  ["a change", "this.database.client.detectedObject.deleteMany({});"],
  ["SQL", "tx.$queryRaw`SELECT id\n FROM analyses WHERE id = ${id}`;"],
  ["a join in SQL", 'tx.$queryRaw`SELECT 1 FROM profile_versions v JOIN "analyses" a ON true`;'],
  ["a relation", "tx.profileVersion.findMany({ where: { analyses: { some: {} } } });"],
  ["a prepared relation", "const all = { include: { analyses: true } };"],
  ["a shared table", "tx.outboxMessage.create({ data });"],
])("%s is refused", async (_name, code) => {
  expect(await countProblems("core/src/modules/profiles/data/bad.ts", code)).toBeGreaterThan(0);
});

it("code outside the modules has no tables", async () => {
  expect(await countProblems("core/src/bad.ts", "tx.analysis.count();")).toBe(1);
});

it("a module may use its own tables, and columns with a similar name", async () => {
  const code = `
    tx.recognitionProfile.findMany({ include: { versions: true } });
    tx.profileVersion.create({ data: { organizationId, profileId } });
    tx.$queryRaw\`SELECT id FROM recognition_profiles FOR UPDATE\`;
    const analyses = await this.analyses.list();
  `;
  expect(await countProblems("core/src/modules/profiles/data/good.ts", code)).toBe(0);
});
