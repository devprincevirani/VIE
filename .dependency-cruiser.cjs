/**
 * Boundary rules from section 3 of the specification.
 * tests/architecture proves that each rule catches a violation.
 *
 * @type {import("dependency-cruiser").IConfiguration}
 */
module.exports = {
  forbidden: [
    {
      name: "no-imports-between-services",
      comment: "Services talk through HTTP or messages. Put shared formats in packages/contracts.",
      severity: "error",
      from: { path: "^services/([^/]+)/" },
      to: { path: "^services/", pathNot: "^services/$1/" },
    },
    {
      name: "web-uses-only-contracts",
      comment: "The web app talks to Core over HTTP and must not contain server code.",
      severity: "error",
      from: { path: "^apps/" },
      to: { path: "^(services|packages)/", pathNot: "^packages/contracts/" },
    },
    {
      name: "shared-parts-know-no-page",
      comment: "Every page uses the parts in ui, so a part gets what it needs from the page.",
      severity: "error",
      from: { path: "^apps/web/ui/" },
      to: { path: "^apps/web/(app|features|kit|screens)/" },
    },
    {
      name: "blocks-know-no-feature",
      comment: "A block works for any data. Give it the address, the format and what to show.",
      severity: "error",
      from: { path: "^apps/web/kit/" },
      to: { path: "^apps/web/(app|features)/" },
    },
    {
      name: "packages-do-not-use-services",
      comment: "Shared packages contain no business rules, so they never need a service or an app.",
      severity: "error",
      from: { path: "^packages/" },
      to: { path: "^(services|apps)/" },
    },
    {
      name: "contracts-stay-small",
      comment: "Contracts run in the browser and in every service, so they may use only zod.",
      severity: "error",
      from: { path: "^packages/contracts/src/", pathNot: "\\.test\\.ts$" },
      to: { pathNot: "(^packages/contracts/src/|(^|/)node_modules/zod/|^zod)" },
    },
    {
      name: "modules-use-public-functions",
      comment: "Import another module only through its index.ts, never its private files.",
      severity: "error",
      from: { path: "^services/([^/]+)/src/modules/([^/]+)/" },
      to: {
        path: "^services/$1/src/modules/[^/]+/",
        pathNot: "^services/$1/src/modules/($2/|[^/]+/index\\.ts$)",
      },
    },
    {
      name: "rules-stay-pure",
      comment: "Business rules only decide. Pass them the data they need from a use case.",
      severity: "error",
      from: {
        path: "^(services/[^/]+/src/modules/[^/]+/rules)/",
        pathNot: "\\.test\\.ts$",
      },
      to: { pathNot: "(^$1/|^packages/contracts/|(^|/)node_modules/zod/|^zod)" },
    },
    {
      name: "use-cases-do-not-use-entry-points",
      comment: "Controllers and message handlers call use cases, never the other way around.",
      severity: "error",
      from: { path: "^(services/[^/]+/src/modules/[^/]+)/use-cases/" },
      to: { path: "^$1/(http|messages)/" },
    },
    {
      name: "provider-libraries-only-in-adapters",
      comment: "AI and hosting providers must be replaceable, so their libraries stay in adapters.",
      severity: "error",
      from: {
        path: "^(apps|packages|services)/",
        pathNot: "^(services/ai/src/adapters|packages/infrastructure/src)/",
      },
      to: {
        path: "(^|/)(@google/(genai|generative-ai)|@google-cloud/|@aws-sdk/|@azure/|openai|groq-sdk|ollama|@anthropic-ai/)",
      },
    },
    {
      name: "queue-library-only-in-infrastructure",
      comment:
        "Services send and receive through packages/infrastructure, so the queue can change.",
      severity: "error",
      from: {
        path: "^(apps|packages|services)/",
        pathNot: "^packages/infrastructure/src/",
      },
      to: { path: "(^|/)bullmq(/|$)" },
    },
    {
      name: "no-circular-imports",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "no-missing-imports",
      severity: "error",
      from: {},
      to: { couldNotResolve: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules|(^|/)dist/" },
    exclude: { path: "(^|/)((\\.next|generated|coverage)/|next-env\\.d\\.ts$)" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.base.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "types", "node", "default"],
      extensions: [".ts", ".tsx", ".js", ".mjs", ".json"],
    },
  },
};
