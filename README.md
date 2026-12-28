# VIE: Vision Intelligence Engine

VIE turns photos into structured data that other software can use.

A company sends a photo and says what it wants to know. VIE asks one or more AI models, checks the answer, and returns it in one standard format. People can correct the results, and those corrections show how accurate VIE really is.

> **Status:** M2, the first analysis, is done. You can upload a photo and see what the AI found, on your own computer. There is no sign-in yet, so VIE answers only on the computer where it runs.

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
- Use a free AI model on your own computer, or one from Groq, Google Gemini, OpenAI and other platforms. You add them on a page. Hugging Face models come later.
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
  AI --> Local[Local AI, on this computer]
  AI --> Cloud[Groq, Gemini, OpenAI and others]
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
| M1 | Foundation: the project runs with one command | Done |
| M2 | Upload a photo and see what the AI of your choice found | Done |
| | New interface: results in 3D, and new pages from one file. Added before M3. | Built |
| M3 | Accuracy test on real photos, then decide whether to continue | Planned |
| M4 | Accounts, roles and API keys | Planned |
| M5 | Recognition profiles and public API | Planned |
| M6 | Human review and quality checks | Planned |
| M7 | Online hosting and private beta | Planned |
| M8 | Specialized models, where they are needed | Planned |
| M9 | Public launch | Planned |

## Using it

You need only [Docker Desktop](https://www.docker.com/products/docker-desktop/). In the project folder, run:

```bash
docker compose -f docker-compose.app.yml up --build --detach --wait
```

Then open http://localhost:3001. The first start takes several minutes, because it also downloads the AI model (1.3 GB). How to stop, update and make a backup is in [Run VIE in Docker](docs/deployment/DOCKER.md).

To give VIE to another person, run `pnpm docker:share`. It makes one file, and the other person needs only Docker Desktop. See [Give VIE to another person](docs/deployment/DOCKER.md#give-vie-to-another-person).

### Choose the AI

At the start, VIE uses the local AI. To use another one, open the page **AI models**:

1. Press **Add AI**, choose the platform, paste your key and choose a model. VIE checks the key at once.
2. Press **Use this**. Every new photo now goes to that AI, without a restart.

| Platform | You enter | Who receives the photo |
|---|---|---|
| **Local AI**, LFM3-VL 2B | Nothing | Nobody. It is free and has no limit. On a computer without a graphics card, a photo takes about a minute. |
| **Ollama** on your computer | Model | Nobody, with a model on your computer |
| **Groq**, **Google Gemini** or **OpenAI** | Key and model | That company |
| **Other**, with the OpenAI format, such as OpenRouter | Address, key and model | The company behind that address |

You can save several, and exactly one is active. Choose a model that can read photos and say where things are, because a weak model gives wrong boxes. VIE saves keys encrypted and never shows them again.

If the active AI does not work, VIE says so. It never changes to another one by itself.

## Developing it

You need [Node.js 26](https://nodejs.org), [pnpm 12](https://pnpm.io) and [Docker Desktop](https://www.docker.com/products/docker-desktop/). Open Docker Desktop first, then run:

```bash
pnpm install
pnpm env:init
pnpm dev
```

The first start also downloads the AI model (1.3 GB). Then open http://localhost:3001.

| Address | Shows |
|---|---|
| http://localhost:3001 | Analyze a photo |
| http://localhost:3001/analyses | History: every analyzed photo |
| http://localhost:3001/ai-models | The AI that VIE uses |
| http://localhost:3001/status | Whether every part of VIE works |
| http://localhost:3001/components | Every part of the interface. Only with `pnpm dev`. |
| http://localhost:4000/api/docs | API documentation |

Press `Ctrl + C` to stop the app, then run `pnpm infra:down` to stop its databases and the local AI. Your data is kept.

Run `pnpm check` before saving changes to git. More commands and help with problems are in [Local development](docs/deployment/LOCAL-DEVELOPMENT.md).

## Documents

| Read this | To learn |
|---|---|
| [Specification](VIE-MASTER-SPECIFICATION.md) | What VIE does and what gets built. Start here. |
| [Development rules](DEVELOPMENT-RULES.md) | Everyday rules for working on the code |
| [Architecture](docs/architecture/ARCHITECTURE.md) | How the parts fit together, and why |
| [Code structure](docs/architecture/CODE-STRUCTURE.md) | Where code goes, and which design patterns are used |
| [Design](docs/DESIGN.md) | How the interface looks, and how to add a page |
| [Service boundaries](docs/architecture/SERVICE-BOUNDARIES.md) | What each service owns, and how they talk |
| [Data flow](docs/architecture/DATA-FLOW.md) | What happens to a photo from upload to result |
| [AI orchestration](docs/architecture/AI-ORCHESTRATION.md) | How a profile becomes model calls |
| [Provider abstraction](docs/architecture/PROVIDER-ABSTRACTION.md) | How to add an AI provider or model |
| [Database design](docs/database/DATABASE-DESIGN.md) | How data is stored and kept separate |
| [Run VIE in Docker](docs/deployment/DOCKER.md) | Using VIE without installing anything else |
| [Local development](docs/deployment/LOCAL-DEVELOPMENT.md) | Commands, ports and help with problems |
| [Security](docs/security/SECURITY.md) | Main risks and protections |
| [Hosting on AWS](docs/deployment/AWS-MIGRATION.md) | One option for running VIE online |
