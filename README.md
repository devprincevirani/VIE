# VIE: Vision Intelligence Engine

VIE turns photos into structured data that other software can use.

A company sends a photo and says what it wants to know. VIE asks one or more AI models, checks the answer, and returns it in one standard format. People can correct the results, and those corrections show how accurate VIE really is.

> **Status:** M2, the first analysis, is done. You can upload a photo and see what the AI found, on your own computer. You can also make templates, which say what to look for and which JSON you get back. Everyone logs in with their own account, and sees only their own photos. VIE answers only on the computer where it runs. Only the test version on Render can be opened online, and asks for one more password first.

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

Renovation is the first industry. What VIE looks for is set in a **recognition profile**, not in the code. In the web app it is called a **template**, and you can make your own for any other subject.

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
| | Templates: your own instructions and your own JSON. The first part of M5, added before M3. | Built |
| M3 | Accuracy test on real photos, then decide whether to continue | Planned |
| M4 | Accounts, roles and API keys | The login with an admin and users is built. The rest is planned |
| M5 | The rest of recognition profiles, and the public API | Planned |
| M6 | Human review and quality checks | Planned |
| M7 | Online hosting and private beta | Planned |
| M8 | Specialized models, where they are needed | Planned |
| M9 | Public launch | Planned |

## Using it

You need only [Docker Desktop](https://www.docker.com/products/docker-desktop/). In the project folder, run:

```bash
docker compose -f docker-compose.app.yml up --build --detach --wait
```

Then open http://localhost:3001. The first start takes several minutes, because it also downloads the AI models (3.1 GB). How to stop, update and make a backup is in [Run VIE in Docker](docs/deployment/DOCKER.md).

### The first start and the login

The first person who opens VIE makes the account of the admin: a name, an email address and a password of at least 10 characters. The page **Users** then adds other people. VIE sends no email, so tell them their first password yourself. They can change it under their name, with **Change password**.

| | Admin | User |
|---|---|---|
| Analyze photos, choose the AI for a photo, use templates | Yes | Yes |
| See photos, results and the history | All | Only their own |
| Delete a photo | All | Only their own |
| Make, change and delete templates | Yes | No |
| Add, change and delete AI models | Yes | No |
| Add people, give a new password, block | Yes | No |

After an update from a version without a login, the photos and results that you already have belong to nobody. Only an admin sees them.

Someone who forgets their password asks an admin for a new one. When the only admin forgets it, run this in the project folder, while VIE runs. It asks for the email address and a new password, and does not show the password.

| How you run VIE | Command |
|---|---|
| With `pnpm dev` | `pnpm --filter @vie/core reset-password` |
| In Docker | See [Run VIE in Docker](docs/deployment/DOCKER.md#if-the-only-admin-forgets-the-password) |
| On Render | See [VIE on Render](docs/deployment/RENDER.md#if-the-only-admin-forgets-the-password) |

What the login protects, and what it does not, is in [Security](docs/security/SECURITY.md#login).

To give VIE to another person, run `pnpm docker:share`. It makes one file, and the other person needs only Docker Desktop. See [Give VIE to another person](docs/deployment/DOCKER.md#give-vie-to-another-person).

### Choose the AI

VIE comes with two local AIs, **Fast** and **Careful**. Careful is a little slower and makes fewer mistakes about damage. Choose one on the page **Analyze**. Only one is in memory, so the first photo after a change takes about 10 to 15 seconds longer.

A new installation starts with Careful. An existing one keeps the AI that is active, and its local AI is now called Fast. Updating it downloads one more file (1.8 GB).

To use an AI of another platform, open the page **AI models**:

1. Press **Add AI**, choose the platform, paste your key and choose a model. VIE checks the key at once.
2. Press **Use this**. Every new photo now goes to that AI, without a restart.

| Platform | You enter | Who receives the photo |
|---|---|---|
| **Local AI – Fast** and **Local AI – Careful**, LFM3-VL 2B | Nothing | Nobody. They are free and have no limit. On a computer without a graphics card, a photo takes about a minute. |
| **Ollama** on your computer | Model | Nobody, with a model on your computer |
| **Groq**, **Google Gemini** or **OpenAI** | Key and model | That company |
| **Other**, with the OpenAI format, such as OpenRouter | Address, key and model | The company behind that address |

You can save several, and exactly one is active. Choose a model that can read photos and say where things are, because a weak model gives wrong boxes. VIE saves keys encrypted and never shows them again.

If the active AI does not work, VIE says so. It never changes to another one by itself.

### Make a template

A template says what VIE looks for and which JSON you get back. Open the page **Templates**. You can add a ready-made one: vehicle damage, shop shelf, property listing, site safety or receipt. Or press **New template**:

1. Write what the AI should do, as you would say it to a person.
2. Show what the answer should look like, with an example in JSON. You can also fill in a form with the fields, or paste a JSON Schema.
3. Press **Save and try on a photo**.

```json
{
  "vehicle_type": "car | van | motorcycle",
  "safe_to_drive": true,
  "damages": [
    { "part": "which part is damaged", "severity": "low | medium | high", "place": "box" }
  ]
}
```

| In the example | The AI gives |
|---|---|
| `"which part is damaged"` | Text. Your sentence tells the AI what to write. |
| `"low \| medium \| high"` | One of these |
| `true`, `3` | Yes or no, a number |
| `"box"` | The place, which VIE also draws on the photo |
| `[ ]` | A list. Write one item, and the AI adds as many as it finds. |

You get exactly these fields back, in `data` of the result. A field is `null` when the photo does not show it. VIE makes sure of the form, not that every answer is right.

Every change of the instructions or the fields makes a new version. Old results keep theirs, and you can go back. The template **Renovation** cannot be changed, but you can make a copy. With a local AI, short instructions with a few fields work best.

VIE is not made to recognize who a person is, to give medical advice or to read identity cards. Do not make templates for that.

## Developing it

You need [Node.js 26](https://nodejs.org), [pnpm 12](https://pnpm.io) and [Docker Desktop](https://www.docker.com/products/docker-desktop/). Open Docker Desktop first, then run:

```bash
pnpm install
pnpm env:init
pnpm dev
```

The first start also downloads the AI models (3.1 GB). Then open http://localhost:3001.

| Address | Shows |
|---|---|
| http://localhost:3001 | Analyze a photo |
| http://localhost:3001/analyses | History: every analyzed photo |
| http://localhost:3001/templates | Templates: what VIE looks for, and the JSON you get back |
| http://localhost:3001/ai-models | The AI that VIE uses. Only for an admin. |
| http://localhost:3001/users | Users: who can log in, and their roles. Only for an admin. |
| http://localhost:3001/status | Whether every part of VIE works |
| http://localhost:3001/components | Every part of the interface. Only with `pnpm dev`. |
| http://localhost:4000/api/docs | API documentation |

Press `Ctrl + C` to stop the app, then run `pnpm infra:down` to stop its databases and the local AIs. Your data is kept.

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
| [VIE on Render](docs/deployment/RENDER.md) | A free test version online, with a password |
| [Hosting on AWS](docs/deployment/AWS-MIGRATION.md) | One option for running VIE online |
