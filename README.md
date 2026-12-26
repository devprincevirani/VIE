# VIE: Vision Intelligence Engine

VIE turns photos into structured data that other software can use.

A company sends a photo and says what it wants to know. VIE asks one or more AI models, checks the answer, and returns it in one standard format. People can correct the results, and those corrections show how accurate VIE really is.

> **Status:** planning. The design is written, but there is no application code yet.

## Example

A renovation company sends a photo of a kitchen. VIE returns data like this, shortened here:

```json
{
  "status": "completed",
  "images": [
    {
      "classifications": [{ "label": "kitchen" }],
      "objects": [
        {
          "label": "ceiling_fan",
          "attributes": { "condition": "good" },
          "box": { "x": 0.25, "y": 0.12, "width": 0.3, "height": 0.28 }
        }
      ]
    }
  ]
}
```

Renovation is the first industry. What VIE looks for is set in a **recognition profile**, not in the code, so other industries can be added later.

## What it will do

- Read photos, including HEIC photos from iPhones.
- Use Google Gemini first, and support other providers, local models and Hugging Face models.
- Let each company choose what to recognize and which data it gets back.
- Let people review and correct results.
- Measure accuracy on real photos before a new profile version is published.
- Keep each company's data separate.
- Offer an API, webhooks and a web app.

## How it is built

```mermaid
flowchart LR
  Web[Web app] --> Core
  Customer[Customer systems] --> Core
  Core --> Image
  Core --> AI
  AI --> Image
  AI --> Cloud[Gemini and other providers]
  AI --> Vision[Vision, Python]
```

| Service | Job |
|---|---|
| **Core** | Public API, accounts, profiles, analyses, reviews, usage |
| **Image** | Uploads, file checks, resizing, storage |
| **AI** | Connects to AI models and keeps provider keys private |
| **Vision** | Runs Hugging Face and other Python models |

Main technology: Next.js, NestJS, TypeScript, PostgreSQL, Redis, and Python for the Vision service.

## Build order

| Milestone | Result | Status |
|---|---|---|
| M1 | Foundation: the project runs with one command | Next |
| M2 | Upload a photo and see what Gemini found | Planned |
| M3 | Accuracy test on real photos, then decide whether to continue | Planned |
| M4 | Accounts, roles and API keys | Planned |
| M5 | Recognition profiles and public API | Planned |
| M6 | Human review and quality checks | Planned |
| M7 | Online hosting and private beta | Planned |
| M8 | Specialized models, where they are needed | Planned |
| M9 | Public launch | Planned |

## Running it

There is nothing to run yet. Setup steps will be added here in M1. The planned commands are in [Local development](docs/deployment/LOCAL-DEVELOPMENT.md).

## Documents

| Read this | To learn |
|---|---|
| [Specification](VIE-MASTER-SPECIFICATION.md) | What VIE does and what gets built. Start here. |
| [Development rules](DEVELOPMENT-RULES.md) | Everyday rules for working on the code |
| [Architecture](docs/architecture/ARCHITECTURE.md) | How the parts fit together, and why |
| [Service boundaries](docs/architecture/SERVICE-BOUNDARIES.md) | What each service owns, and how they talk |
| [Data flow](docs/architecture/DATA-FLOW.md) | What happens to a photo from upload to result |
| [AI orchestration](docs/architecture/AI-ORCHESTRATION.md) | How a profile becomes model calls |
| [Provider abstraction](docs/architecture/PROVIDER-ABSTRACTION.md) | How to add an AI provider or model |
| [Database design](docs/database/DATABASE-DESIGN.md) | How data is stored and kept separate |
| [Security](docs/security/SECURITY.md) | Main risks and protections |
| [Hosting on AWS](docs/deployment/AWS-MIGRATION.md) | One option for running VIE online |
