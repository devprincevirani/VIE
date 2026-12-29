# Code structure

Where code goes inside a service and the web app, and which design patterns VIE uses. How the services fit together is in [Architecture](ARCHITECTURE.md).

**Status:** built. Good examples are `analyses` in Core, `images` in Image and `executions` in AI.

## The shape of a module

Core, Image and AI all use the same shape:

```text
services/core/src/modules/analyses/
├── index.ts              the only file other modules may import
├── analyses.module.ts    connects the parts
├── http/                 controllers
├── messages/             message handlers
├── use-cases/            one file for each action, such as start-analysis.ts
├── rules/                decisions
└── data/                 database queries
```

| Folder | Does | May use |
|---|---|---|
| `http/`, `messages/` | Reads the request or message, then calls one use case | `use-cases/` |
| `use-cases/` | Checks permission, opens the transaction, and calls rules and queries | `rules/`, `data/`, interfaces, another module's `index.ts` |
| `rules/` | Decides, using only the data it is given | `packages/contracts` and Zod |
| `data/` | Reads and writes this module's own tables | The database |

- Create a folder when it gets its first file. A small module, such as `status`, stays flat.
- Tests sit next to the file they test. Rules need no database, so their tests are fast.
- AI provider code goes in `services/ai/src/adapters/`. Code that several services need goes in `packages/`.

## The shape of the web app

```text
apps/web/
├── screens/     one file for each page
├── kit/         describes a page, and has the blocks and the menu
├── features/    parts for one subject, such as analyses
├── ui/          parts that every page uses, such as buttons
├── lib/         requests to Core
└── app/         the frame around each page, colors, and pages with an ID in the address
```

| Folder | May use |
|---|---|
| `ui/` | `lib/` |
| `kit/` | `ui/`, `lib/` |
| `features/` | `kit/`, `ui/`, `lib/` |
| `screens/` | `features/`, `kit/`, `ui/`, `lib/` |

`kit/screens.ts` finds the page files by itself, so a new page needs no other change. How to add one, and what each part is for, is in [Design](../DESIGN.md).

## What is checked

`pnpm check` fails when:

| Rule | Stops |
|---|---|
| `no-imports-between-services` | A service importing another service |
| `modules-use-public-functions` | Importing another module's private files |
| `rules-stay-pure` | `rules/` using a database, a framework or another folder |
| `use-cases-do-not-use-entry-points` | `use-cases/` using `http/` or `messages/` |
| `shared-parts-know-no-page` | `ui/` in the web app using `kit/`, `features/`, `screens/` or `app/` |
| `blocks-know-no-feature` | `kit/` in the web app using `features/` or `app/` |
| `provider-libraries-only-in-adapters` | AI and hosting libraries outside adapters |
| `queue-library-only-in-infrastructure` | BullMQ outside `packages/infrastructure` |

The rules are in `.dependency-cruiser.cjs`.

Another check stops a module from using another module's tables, in a query, a relation or SQL. The comment `/// Module: analyses` above a model in `schema.prisma` says whose table it is, and a table without it is an error. The check is in `tests/architecture/table-rules.mjs` and runs with ESLint.

## Design patterns

Use a pattern to solve a problem you can name. If you cannot name the problem, write the simple version.

### In the code since M1

| Pattern | Where |
|---|---|
| Singleton, Dependency Injection | NestJS creates one `Database` and one `RedisConnection`, and passes them to the classes that need them |
| Factory | `createApp` and `createLoggingModule`, as simple functions |
| Builder | The API documentation settings in `docs.ts` |
| Object Pool, Lazy Initialization | Database connections are reused, and the first one opens when it is needed |
| Adapter | `PrismaPg` connects Prisma to the PostgreSQL driver |
| Facade | Each module's `index.ts` |
| Observer | Reacting to Redis connection errors |
| Chain of Responsibility | A request passes through logging, checks, the controller and error handling |

### Added since M2

| Pattern | Problem it solves | Where | From |
|---|---|---|---|
| Adapter | Every AI provider has its own format | `services/ai/src/adapters/` | M2 |
| Strategy | One provider must be replaceable by another | `VisionModelAdapter`, `FileStorage` | M2 |
| Factory | Something must choose the adapter for a deployment, in one place | AI service | M2 |
| State | A finished analysis must not start running again | One table of allowed changes in `analyses/rules/` | M2 |
| Command | Work must be saved, sent, repeated and cancelled | Messages such as `ai.run-step.v1` | M2 |
| Repository | Queries must be easy to find and change | `data/` | M2 |
| Event-Driven Architecture | Slow work must not block a request | Messages between services | M2 |
| Outbox and Inbox | A crash must not lose a message, and a repeat must do nothing | `packages/infrastructure` | M2 |
| Unit of Work | Everything in a transaction must belong to one organization | `Database.asOrganization()` | M2 |
| Bulkhead | A slow provider must not block the others | One queue for each deployment. The two local AIs share one | M2 |
| Proxy | A provider that keeps failing must get a pause | Around an adapter in the AI service | M3 |
| Mediator | Steps must run in the right order without knowing each other | Core `analyses` | M3, M5 |
| Observer | Customers' systems must hear when an analysis finishes | Webhooks | M5 |

A repository here is a plain class. Create an interface only when there are two real versions, such as files on disk and files in S3.

### Not used

Abstract Factory, Bridge, Composite, CQRS, Event Sourcing, Flyweight, Memento, Prototype, Template Method and Visitor solve problems VIE does not have. A base repository that every module extends is also left out, because it hides what each query does.

## Adding a module

1. Create `modules/<name>/` with `index.ts` and `<name>.module.ts`, and add the module to `app.module.ts`.
2. Write the rule and its test first, then the use case, the query and the controller.
3. Say who may use each address. Without a rule it needs a login. `@AdminOnly()` and `@Public()` from `access.ts` change that, and `@CurrentContext()` gives the person and the organization.
4. Export from `index.ts` only what another module needs.
5. Write `/// Module: <name>` above each of its tables in `schema.prisma`, and give every table with customer data an `organization_id` and Row-Level Security in its first migration. The two stored-file tables of Image are the only exception: they take the place of a folder, and a signed link protects each file.
6. Run `pnpm check`.

## Adding a message

1. Add its format to `packages/contracts`, with a version in the name.
2. Send it from a use case, in the same transaction as the change that caused it.
3. Handle it in the receiver's `messages/` folder by calling a use case.
4. Test that receiving it twice has the same effect as receiving it once.
5. Add it to the table in [Service boundaries](SERVICE-BOUNDARIES.md#messages).

## Adding an AI provider

Follow [Provider abstraction](PROVIDER-ABSTRACTION.md#adding-a-provider). Nothing outside the AI service changes.

## Adding a ready-made template

A ready-made template is only data. The words of a subject, such as "vehicle", belong in its file and nowhere else in the code.

1. Copy a file in `services/core/src/modules/profiles/ready-made/`, such as `receipt.ts`, and change it. `shapes.ts` there has a short name for each kind of field.
2. Add it to the list in `index.ts` there. The page **Templates** shows them in this order.
3. Add its name to `ready-made.test.ts`. The tests also check that it is short enough for the local AI: at most 600 characters and 10 fields.
4. Try it on a real photo with the local AI.

A person who added the template before keeps their own copy, so a later change of the file does not reach them.

## Adding a kind of task

VIE has two: `detect` finds objects from a list, and `extract` gives an answer that a person designed. Most new subjects need a template, not a new kind of task.

1. Add what the task needs and what it gives back to `packages/contracts/src/vision.ts`.
2. Add a case to `prepareTask` in `services/ai/src/adapters/prepare-task.ts`: the instructions, the JSON Schema and the function that reads the answer. The type check fails until the case is there. The adapters do not change.
3. In Core, decide in `analyses/use-cases/complete-step.ts` which part of the result it fills. Add its name to `task` in `packages/contracts/src/analysis.ts`, for the list of analyses.
4. Show it in the web app, in `features/analyses/`.
5. Test the reader with good, bad and cut off answers.
