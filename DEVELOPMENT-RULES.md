# Development rules

The everyday version of the [specification](VIE-MASTER-SPECIFICATION.md). If they disagree, the specification is right.

## Services

1. There are four: Core, Image, AI and Vision. Ask before adding, splitting or merging one.
2. Only Core is public.
3. Never import another service's code or use its database.
4. In Core, never use another module's tables.
5. Use HTTP for quick answers and messages for slow work.
6. Every call has a time limit, and every message can safely arrive twice.
7. Every service checks the organization itself.

## Code

1. Use TypeScript strict mode, and explain any use of `any`.
2. Check everything that comes from outside, including AI answers.
3. Provider libraries appear only in adapters.
4. No renovation words or rules in the code. They belong in a profile.
5. Shared packages contain no business rules.
6. Add a library, table or interface only when the current milestone needs it.
7. Give every module the shape in [Code structure](docs/architecture/CODE-STRUCTURE.md).
8. Keep databases and frameworks out of business rules.
9. Use a design pattern only for a problem you can name.
10. Build pages from the shared parts and colors in [Design](docs/DESIGN.md).

## Data

1. Change databases only through migrations.
2. Every customer table has `organization_id` and Row-Level Security from its first migration.
3. Published profiles and locked datasets never change.
4. Corrections never replace the model's answer.
5. Store file keys, never paths or links.

## AI

1. Never send a customer's photo to a free tier.
2. Never compare confidence between models.
3. Do not call a model better without an evaluation. Show the number of photos and the range.
4. Check the license, size and safety of a model, and ask before downloading it.

## Secrets

1. Never put keys or passwords in git, logs or chat.
2. Only the AI service reads provider keys.

## Testing

1. New work has tests. Anything with customer data has a test that tries to reach another company's data.
2. Run `pnpm check` before calling work finished.
3. Do not say something works until it has been tested.

## Ask first

- Deleting data or replacing existing work
- Spending money or creating hosted services
- Downloading AI models
- Changing the architecture or an agreed target

## Finishing a milestone

Report what was built, files, libraries, migrations, test results, open problems, how to run it and changed decisions. Wait for approval before the next milestone.
