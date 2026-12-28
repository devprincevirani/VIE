import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));

/**
 * ESLint rules that keep each module of a service on its own tables. The comment "/// Module: name"
 * above a model in schema.prisma says whose table it is. Only packages/infrastructure uses a table
 * of the module "none".
 */
export function createTableRules() {
  return readdirSync(`${root}services`).flatMap((service) => {
    const folder = `services/${service}`;
    const models = readModels(readFileSync(`${root}${folder}/prisma/schema.prisma`, "utf8"));
    const modules = readdirSync(`${root}${folder}/src/modules`);
    for (const { name, module } of models) {
      if (module !== "none" && !modules.includes(module)) {
        throw new Error(
          `Say whose table ${name} is in ${folder}/prisma/schema.prisma, for example "/// Module: ${modules[0]}".`,
        );
      }
    }
    const config = (files, ignores, module) => ({
      files: [files],
      ignores: ["**/*.test.ts", "**/test-*.ts", ...ignores],
      rules: { "no-restricted-syntax": ["error", ...restrictions(models, module)] },
    });
    return [
      config(`${folder}/src/**/*.ts`, [`${folder}/src/modules/**`], undefined),
      ...modules.map((module) => config(`${folder}/src/modules/${module}/**/*.ts`, [], module)),
    ];
  });
}

/** @param {string} schema */
function readModels(schema) {
  const models = [...schema.matchAll(/((?:^\/\/\/.*\n)*)^model (\w+) \{\n([\s\S]*?)^\}/gm)].map(
    ([, comment, name, body]) => ({
      name,
      module: /^\/\/\/ Module: (\S+)$/m.exec(comment)?.[1],
      table: /@@map\("(\w+)"\)/.exec(body)?.[1] ?? name,
      fields: [...body.matchAll(/^ {2}(\w+)\s+(\w+)/gm)].map(([, field, type]) => ({
        field,
        type,
      })),
    }),
  );
  return models.map((model) => ({
    ...model,
    // Fields that lead to another table.
    relations: model.fields.filter(({ type }) => models.some(({ name }) => name === type)),
  }));
}

function restrictions(models, module) {
  const foreign = models.filter((model) => model.module !== module);
  if (foreign.length === 0) return [];
  const own = models.filter((model) => model.module === module);
  const message =
    "This table belongs to another module. Use a function from that module's index.ts.";
  const oneOf = (names) => `/^(${[...new Set(names)].join("|")})$/`;
  const clientNames = foreign.map(({ name }) => name.charAt(0).toLowerCase() + name.slice(1));
  const tables = foreign.map(({ table }) => table).join("|");
  const relations = own
    .flatMap((model) => model.relations)
    .filter(({ type }) => foreign.some(({ name }) => name === type))
    .map(({ field }) => field);

  const query = "/^(find|create|update|upsert|delete|count|aggregate|groupBy)/";
  const selectors = [
    // tx.analysis.findMany()
    `MemberExpression[property.name=${query}] > MemberExpression.object[property.name=${oneOf(clientNames)}]`,
    // tx.$queryRaw`SELECT * FROM analyses`
    `TemplateElement[value.raw=/\\b(FROM|JOIN|INTO|UPDATE|TABLE)\\s+"?(${tables})\\b/i]`,
  ];
  if (relations.length > 0) {
    const relation = `Property[key.name=${oneOf(relations)}]`;
    selectors.push(
      // tx.analysis.findMany({ where: { profileVersion: { ... } } })
      `CallExpression[callee.property.name=${query}] ${relation}`,
      // const withProfile = { include: { profileVersion: true } }
      `Property[key.name=/^(include|select)$/] ${relation}`,
    );
  }
  return selectors.map((selector) => ({ selector, message }));
}
