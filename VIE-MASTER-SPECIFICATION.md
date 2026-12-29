# VIE: Vision Intelligence Engine

## Product and engineering specification, version 2

VIE turns photos into structured data that other software can use.

| | |
|---|---|
| First users | Outside companies, through an API and a web app |
| First industry | Renovation |
| Architecture | Four services: Core, Image, AI and Vision |
| First AI | A model on the user's own computer. Others, such as Groq, Google Gemini and OpenAI, are added on a page. |
| Development | On a Mac first, and in Docker for other test users. Hosted online before the first company gets access. |
| Status | M1, M2, the new interface, templates and the login are built. Templates are the first part of M5, and the login is the first part of M4. Everything else is still design. |

Version 1 is kept in [docs/archive](docs/archive/VIE-MASTER-SPECIFICATION-v1.md). [Section 24](#24-changes-from-version-1) lists what changed and why.

---

# 1. Product

## 1.1 The problem

Companies collect many photos but cannot search, count or compare what is in them. People look at each photo and type the details by hand.

VIE does that work through one API. A company describes what it wants to know, sends photos, and gets data in a fixed format. People can correct the results, and those corrections show how accurate VIE really is.

## 1.2 Who uses it

| User | Needs |
|---|---|
| Developer at a customer company | A clear API, predictable results and useful errors |
| Operations person at a customer company | To see results, correct them and trust them |
| VIE administrator | To control models, customers, cost and quality |

## 1.3 Renovation comes first

The first recognition profile answers four questions about a photo:

1. What type of room is it?
2. Which fixtures and materials can be seen?
3. What condition are they in?
4. How many of each are there?

These questions are data in a profile. Renovation words and rules must never appear in the code of Core, Image, AI or Vision. A second industry should need a new profile, not new code. [Section 6.4](#64-subjects-that-suit-vie) lists the ones that VIE has.

## 1.4 First release

The first release is the private beta in M7. It includes:

- Uploading photos, including iPhone photos.
- Recognition with Gemini, using a profile the company can change.
- An API, API keys, webhooks and documentation.
- Human review and corrections.
- Accuracy tests before a new profile version is published.
- Usage limits.

It does not include open sign-up, online payment, model training, customers' own AI keys, or mobile apps.

## 1.5 How we measure success

Agree the targets with a likely customer before anyone sees the M3 results. These are starting suggestions:

| Measure | Starting target |
|---|---|
| Room type correct | 90% |
| Fixtures: how many reported items are really there (precision) | 85% |
| Fixtures: how many real items are found (recall) | 80% |
| Condition correct | 80% |
| Count exactly right | 85% |
| AI cost per photo | Below $0.02 |
| Time from request to result | 95% within 60 seconds |
| Data seen by the wrong company | Never |

---

# 2. Principles

1. **Prove accuracy early.** Do not build a platform around results nobody has measured.
2. **Local first.** Everything needed for development runs on a Mac. Only cloud AI models need the internet.
3. **Replaceable providers.** AI and hosting providers sit behind interfaces. Their code stays in adapters.
4. **Separate companies.** Every customer record belongs to one organization, and both the code and the database enforce it.
5. **Never change history.** Published profiles do not change, and each analysis records exactly what it used.
6. **Corrections are not training.** They are stored separately and used to measure quality. Training needs its own project and permission.
7. **Valid is not correct.** A well-formed answer can still be wrong about the photo.
8. **Add things when they are needed.** No service, interface, table or library is added for a future that may not come.

---

# 3. Architecture

```mermaid
flowchart LR
  Web[Web app] --> Core
  Customer[Customer systems] --> Core
  Core --> Image
  Core --> AI
  AI --> Image
  AI --> Local[Local AI, llama.cpp]
  AI --> Cloud[Groq, Gemini, OpenAI and others]
  AI --> Vision[Vision, Python]
```

## 3.1 Services

| Service | Port | Database | Owns | Why it is separate | Added in |
|---|---|---|---|---|---|
| Core | 4000 | `vie_core` | Public API, accounts, profiles, analyses, reviews, datasets, usage, webhooks | These rules share data closely, so they belong together | M1 |
| Image | 4001 | `vie_image` | Uploads, stored files, resizing, thumbnails | It does heavy work on files from strangers | M2 |
| AI | 4002 | `vie_ai` | Models, provider keys, model calls | It is the only place with provider keys, and it waits on slow providers | M2 |
| Vision | 8000 | None | Hugging Face and other Python models | It uses Python and may need a GPU | M8 |

The web app runs on port 3001 and talks only to Core. It is not one of the four services. It also passes file links on to the Image service, so only port 3001 needs to be open.

## 3.2 Service rules

1. Only Core is public, apart from short-lived file links.
2. A service never reads another service's database or imports its code.
3. Every call and message carries the organization, the user or API key, and a request ID.
4. Every service checks the organization itself, even when Core has already checked.
5. Internal calls carry a signed token that lasts 60 seconds and names the service it is for.
6. Every call has a time limit.
7. Contracts between services live in `packages/contracts` and have versions.
8. Do not add, split or merge services without approval.

## 3.3 HTTP or message

| Situation | Use |
|---|---|
| The caller needs a quick answer | Internal HTTP |
| The work is slow, or can happen later | A message |

Each service has one BullMQ queue where it receives messages. A message name starts with the service that receives it:

| Message | From | To |
|---|---|---|
| `core.image-ready.v1` | Image | Core |
| `core.image-rejected.v1` | Image | Core |
| `ai.run-step.v1` | Core | AI |
| `ai.cancel-step.v1` | Core | AI |
| `core.step-completed.v1` | AI | Core |
| `core.step-failed.v1` | AI | Core |
| `image.delete-organization.v1` | Core | Image |
| `ai.delete-organization.v1` | Core | AI |
| `core.organization-data-deleted.v1` | Image, AI | Core |

**Sending:** a service saves the message in its own database together with the change that caused it. A background process then sends it, so a crash cannot lose it.

**Receiving:** a message can arrive twice. The receiver records its ID and ignores repeats.

**Status:** job status lives in PostgreSQL. The queue only delivers work, and nobody reads status from it.

**Model calls:** the AI service passes each step to an internal queue for its deployment. That queue holds the provider's limits, so a slow or limited provider delays only its own steps. The two local AIs share one queue.

**Cleaning up:** every hour, each service deletes sent messages after 7 days and IDs of handled messages after 30 days. From M5, also saved answers for repeated requests after 24 hours.

## 3.4 Inside Core

Core is one service with separate modules:

| Module | Owns |
|---|---|
| `accounts` | Users, sessions, organizations, members, API keys, audit log |
| `images` | Whose photo it is. The photos themselves belong to the Image service. |
| `profiles` | Recognition profiles and versions |
| `analyses` | Analyses, steps, results |
| `reviews` | Reviews and corrections |
| `quality` | Datasets, correct answers, evaluations |
| `usage` | Plans, usage and limits |
| `webhooks` | Webhooks and deliveries |

A module uses another module only through its public functions, never through its tables. An automatic check enforces this: each table names its module in `schema.prisma`. If one module later needs to run separately, it can become a service without a rewrite.

Every module in Core, Image and AI has the same folders: `http`, `messages`, `use-cases`, `rules` and `data`. [Code structure](docs/architecture/CODE-STRUCTURE.md) explains them and lists the design patterns VIE uses.

Core, Image and AI each run two processes from the same code: one answers requests and one does background work. Both can run in several copies.

---

# 4. Technology

| Part | Choice |
|---|---|
| Web app | Next.js, React, TypeScript, Tailwind CSS |
| Core, Image, AI | NestJS, TypeScript |
| Vision | Python, FastAPI, PyTorch, Transformers |
| Database | PostgreSQL, one database per service |
| Database access | Prisma |
| Messages and background work | BullMQ on Redis |
| Image processing | Sharp, and libheif-js for HEIC |
| Local AI | llama.cpp in Docker, with the model LFM3-VL-2B in two sizes |
| Validation | Zod. For the AI, VIE makes a JSON Schema from the fields that a customer designs. |
| Tests | Vitest, Playwright |
| Logs and tracing | Pino, OpenTelemetry |
| Error reporting | Sentry or similar, from M7 |
| Repository | One repository with pnpm workspaces |
| Local environment | Docker Compose, for the databases or for the whole of VIE |
| Automatic checks | GitHub Actions, from the first push |

Pin exact versions. As of December 2026 use TypeScript 6.0 and Prisma 7.10, because the newest major versions do not yet work with the rest of this list.

---

# 5. AI models

## 5.1 Tasks

Models do different jobs and need different inputs, so each job has its own type.

| Task | Input | Output |
|---|---|---|
| `classify` | One photo, allowed labels | Labels |
| `detect` | One photo, labels to find, optional attributes | Objects with boxes |
| `segment` | One photo, and boxes or labels | Outlines |
| `read_text` | One photo, optional areas | Text with positions |
| `extract` | One or more photos, a person's instructions, the fields of the answer, earlier results | Data with exactly these fields |

`detect` and `extract` are built. For now `extract` gets one photo and no earlier results.

```ts
/** All values are 0 to 1, measured from the top left of the upright photo. */
type Box = { x: number; y: number; width: number; height: number };
type Point = { x: number; y: number };

type ImageInput = {
  imageId: string;
  url: string;
  contentType: "image/jpeg" | "image/png" | "image/webp";
  width: number;
  height: number;
};

type AttributeDefinition = { name: string; allowedValues: string[] };

/** The answer that a person designs. A hint tells the AI what belongs there. "box" is a place on the photo. */
type AnswerShape =
  | { kind: "text" | "number" | "yes_no" | "box"; hint: string }
  | { kind: "choice"; hint: string; choices: string[] }
  | { kind: "list"; hint: string; item: AnswerShape }
  | { kind: "group"; hint: string; fields: { name: string; shape: AnswerShape }[] };

type VisionTask =
  | { type: "classify"; image: ImageInput; labels: string[]; allowMultiple: boolean }
  | { type: "detect"; image: ImageInput; labels: string[]; attributes?: AttributeDefinition[] }
  | { type: "segment"; image: ImageInput; target: { boxes: Box[] } | { labels: string[] } }
  | { type: "read_text"; image: ImageInput; areas?: Box[] }
  | {
      type: "extract";
      images: ImageInput[];
      instructions: string;
      answer: AnswerShape;
      earlierResults?: TaskOutput[];
    };

/** null means the model gave no real score. */
type Confidence = number | null;

type TaskOutput =
  | { type: "classify"; labels: { label: string; confidence: Confidence }[] }
  | {
      type: "detect";
      objects: { label: string; box: Box; attributes: Record<string, string>; confidence: Confidence }[];
    }
  | { type: "segment"; objects: { label: string | null; box: Box; outline: Point[]; confidence: Confidence }[] }
  | { type: "read_text"; texts: { text: string; box: Box | null; confidence: Confidence }[] }
  | { type: "extract"; data: unknown };

type TaskResult = {
  output: TaskOutput;
  rawOutput: unknown;
  modelRevision: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number;
};

type ModelCapability = {
  task: VisionTask["type"];
  maxImages: number;
  maxImageBytes: number;
  supportsAttributes: boolean;
  scoreType: "none" | "self_reported" | "model_score";
};

type HealthStatus = { healthy: boolean; checkedAt: Date; message?: string };

interface VisionModelAdapter {
  getCapabilities(): ModelCapability[];
  run(task: VisionTask, options: { signal: AbortSignal; timeoutMs: number }): Promise<TaskResult>;
  checkHealth(): Promise<HealthStatus>;
}
```

A profile cannot be published if it asks a model for a task the model does not support.

One `extract` task can answer several questions in one call, which usually costs less than separate tasks. M3 measures whether it is also as accurate.

**How `extract` works.** A person writes instructions and designs the answer as a tree of fields. The instructions have at most 4,000 characters, and the answer has at most 60 fields and 6 levels. VIE does the rest:

1. It writes the full instructions for the AI. The person's own words come first, then the fields and the format. People cannot change that last part.
2. It makes the JSON Schema for each AI from the fields. If a platform refuses the schema, the instructions alone ask for the format.
3. It builds the result from the fields, not from the text of the AI. So every field is there, with its own name and kind, and nothing else is. Small mistakes are corrected, such as `"3"` instead of `3`. An answer that cannot be used is an `invalid_output`.

**One place for the kinds of tasks.** In the AI service, only `prepareTask` in `services/ai/src/adapters/prepare-task.ts` knows them. It gives an adapter the instructions, the JSON Schema and the function that reads the answer. So a new platform works with every template, and a new template needs no code.

## 5.2 Adapters

| Adapter | Covers | Added in |
|---|---|---|
| OpenAI-compatible | llama.cpp and Ollama on the user's computer, Groq, OpenAI, and other services with this format | M2 |
| Gemini | Google Gemini API | M2 |
| Vision service | VIE's own Python models | M8 |

Services that share the OpenAI format still differ in limits, extra fields and JSON support, so test each one separately.

Every adapter must:

1. Change a VIE task into the provider's request, and the answer into a `TaskOutput`.
2. Keep the raw answer unchanged.
3. Convert positions to VIE's format. Gemini returns `[ymin, xmin, ymax, xmax]` from 0 to 1000.
4. Report tokens and time. The AI service calculates cost from them.
5. Use the shared error types.

| Error type | Try again? |
|---|---|
| `rate_limited` | Yes, after the wait the provider asks for |
| `timeout` | Yes, if the analysis still has time |
| `provider_unavailable` | Yes, waiting longer each time |
| `invalid_output` | Once |
| `invalid_credentials` | No. Mark the connection unhealthy and alert an administrator. |
| `unsupported_task` | No |
| `content_blocked` | No |
| `image_unavailable`, VIE could not load the photo | Yes, waiting longer each time |
| `image_deleted` | No |

## 5.3 Models and deployments

A **model** is what it is: its name, maker, license and abilities. A **deployment** is one place it runs: its address, version, key, price and health. One model can have several deployments.

Each deployment has a **customer photos allowed** setting:

- It is off by default, and stays off for every free tier.
- An administrator turns it on only after checking the provider's data terms.
- The AI service refuses to send a customer's photo to a deployment where it is off.

**Adding an AI.** A person adds a deployment on the page **AI models**, without a code change or a restart. VIE asks the platform first, so it does not save a wrong key or an unknown model.

| Platform | A person enters | Who receives the photo |
|---|---|---|
| Local AI – Fast and Local AI – Careful | Nothing. They come with VIE and cannot be deleted. Careful is active at the start. | Nobody |
| Ollama on this computer | Model | Nobody, with a model that runs on this computer |
| Groq, Google Gemini, OpenAI | Key and model | That company |
| Other, with the OpenAI format | HTTPS address, key and model | The company behind the address |

**The active AI.** Several can be saved, and exactly one is active. Each new analysis uses it, unless the request names another saved one. An analysis keeps its AI, so a change does not touch photos that already wait. VIE never changes the AI by itself: if it does not work, the analysis fails with a clear message, and a photo for a local AI never goes online.

**Keys.** A key is saved in `model_deployments.encrypted_key`, encrypted with AES-256-GCM. Only the AI service has the secret that opens it, `AI_KEYS_SECRET`, and that secret is not in the database. A key is never shown again, and is never in an answer, log, error or message.

This replaces the earlier rule that keys stay only in a secret store. With that rule, each new key needed a change in a file and a restart, so a person could not add an AI on a page. Its purpose stays the same: the database, or a copy of it, does not reveal a key. When hosted, `AI_KEYS_SECRET` itself is in the secret store.

**Changing and deleting.** The model and the key of a saved AI can change, but not its address, so a key never goes elsewhere. Deleting an AI erases its key and keeps the row, because old results point to it. The active AI cannot be deleted.

**Who can do this.** Only an admin can add, change, activate and delete an AI. Everyone who is logged in can choose one of the saved AIs for a photo.

## 5.4 Models to use

| Stage | Model | Notes |
|---|---|---|
| M2 | LFM3-VL-2B Q8, on the user's computer: **Local AI – Careful** | The normal choice. Free, no limit, and photos stay on the computer. A little slower than Fast, with fewer mistakes about damage. |
| M2 | LFM3-VL-2B Q4, on the user's computer: **Local AI – Fast** | The same model in a smaller file. About 35 to 55 seconds a photo on the development Mac. |
| M2 | Gemini 3.5 Flash-Lite | Suggested for Google Gemini. Fast and cheap. |
| M2 | Any other model that reads photos | Added on the page **AI models**. Not tested by VIE. A weak model gives wrong boxes. |
| M3 | Gemini 3.8 Flash | To compare. Better and more expensive. |
| M2, M3 | Qwen 3.8 27B on Groq | Suggested for Groq. A preview model with low limits, so for testing only. |
| M3, optional | Qwen3.5 4B, on the user's computer | A larger local model, if LFM3-VL-2B is not accurate enough |

Every analysis also says where its photo goes: `local` stays on this computer, `online` goes to a company.

Check for newer models at the start of each milestone.

M8 adds specialized models only for tasks where the models above miss the target. Candidates:

| Model | Task | License |
|---|---|---|
| RF-DETR | Detect, segment | Apache 2.0 for Nano to Large detection and all segmentation sizes. Other detection sizes have a different license. |
| Grounding DINO | Detect from text | Apache 2.0 |
| SAM 3 | Detect and segment from text | SAM License. Needs a legal check, and Meta must grant access to the files. |
| PaddleOCR | Read text | Apache 2.0 |

Do not use Ultralytics YOLO without buying its Enterprise License. Its free license would require publishing VIE's source code.

## 5.5 Local and Hugging Face models

| Where it runs | Suits |
|---|---|
| llama.cpp in Docker, or Ollama | Small models that understand photos and text |
| Vision service | Models that find objects, outline them or read text |
| Rented GPU server | Models too large for the Mac |

Before adding a model:

1. Check its license, including the license of the model file itself.
2. Check that it fits the computer's memory.
3. Fix its exact version.
4. Accept only `safetensors`, `GGUF` or another format that cannot run code, check the fingerprint of the file, and never turn on remote code.
5. Test it on a dataset, not on a few examples.
6. Get approval before downloading it. Model files never go into git.

The development Mac has 16 GB of memory and no usable GPU, so the local AIs look at one photo at a time, and only one of them is in memory. The first photo after a change takes about 10 to 15 seconds longer.

In Docker, the local AIs have no internet access. The models are downloaded once at the first start.

---

# 6. Recognition profiles

A profile tells VIE what to look for, and what the answer looks like. A company can have several.

People know a profile as a **template**. That is its name in the web app. The code, the database and the API say recognition profile.

## 6.1 What a version contains

- The tasks, with their labels, attributes and instructions.
- The deployment for each task, and an optional fallback. Without a deployment, the task uses the active AI (5.3). Until M5, every task does.
- The order of tasks and any conditions.
- The fields of the company's own answer (5.1).
- Rules that check the result, such as "a kitchen has at most two sinks".
- When a person should review the result.
- Limits on time and cost.

Prompts and schemas are part of the version. They have no separate versions of their own, so one number identifies everything.

For now, a version has one task and its time limits. The rest of this list comes later, most of it in M5.

## 6.2 Version states

| State | Meaning |
|---|---|
| Draft | Can be edited |
| Testing | Fixed while it is evaluated. Starting an evaluation moves a draft here, and it can go back to draft. |
| Published | Can never change |
| Archived | Cannot be used for new analyses |

- For now, saving publishes a version at once. The other states come in M5.
- A profile has one active published version. New analyses use it. From M5, a request can also name another published version.
- Rolling back makes an older published version active again. It does not copy or change anything.
- From M6, publishing shows the evaluation results next to those of the active version.

## 6.3 What works now

- **Making a template.** A person writes what the AI should do, and designs the answer. They can write an example in JSON, fill in a form with the fields, or paste a JSON Schema.
- **Versions.** Changed instructions or fields make a new version. A new name or description does not. Old results keep the version they used, and a person can go back to any version.
- **Deleting.** It only hides a template, because old results point to it. Its name can be used again.
- **Ready-made templates.** VIE has five. A person adds one with a click, and can then change it.
- **Renovation.** It is built in, and VIE uses it when a request names no other profile. Nobody can change or delete it, because its words are tuned for the local AI. A person can make a copy and change that.

An organization can have 200 templates, not counting Renovation.

Still to come in M5: drafts, testing before publishing, several steps, conditions, rules, and choosing an AI for each task.

**Who can do this.** Everyone who is logged in can use a template. Only an admin can make, change and delete one, or go back to an older version. When there are several companies, the roles in section 11.1 decide.

## 6.4 Subjects that suit VIE

| Template | Who needs it | What it gives |
|---|---|---|
| Renovation, built in | Builders, home owners | Objects, their condition and their place |
| Vehicle damage | Insurance, car rental, garages | Each damaged part, the kind of damage, how bad it is and its place |
| Shop shelf | Shops, brands | Products, how many there are, their place, and empty spaces |
| Property listing | Real estate | Room, style, condition, features and a short text |
| Site safety | Construction, factories | The helmet and vest of each person, and dangers such as an open edge, with the risk and the place |
| Receipt | Accounting | Shop, date, total and each item |

Good ones to add later: condition of packages, cleaning check for hotel rooms, food and menus, health of plants, reading meters, and counting stock.

VIE should not do these things, because the legal risk is high:

- Recognize who a person is.
- Give medical advice.
- Read identity cards.

Nothing in the code stops a person who writes such a template.

---

# 7. Running an analysis

## 7.1 Steps

1. Core receives the request, checks permission and limits, and saves an analysis as `queued`.
2. Core answers with `202` and the analysis ID.
3. When the photos are ready, Core turns the profile version into steps.
4. Core sends each ready step to the AI service.
5. The AI service calls the model and sends back the result.
6. Core saves it and starts the steps that were waiting for it.
7. When every step is done, Core combines and checks the results, then saves them.
8. Core records usage, opens a review if needed, and sends webhooks.

Progress is saved after each step, so a restart continues where it stopped. A regular check finds steps that have waited too long.

## 7.2 Order

| Mode | How it works | Added in |
|---|---|---|
| Single | One step | M2 |
| Parallel | Steps that do not depend on each other run together | M3 |
| Sequential | A step uses an earlier step's output | M5 |
| Conditional | A step runs only if an earlier result meets a condition | M5 |

Conditions come from a fixed list, such as "this label was found". Customers cannot write code in a profile.

Sequential example: `detect` finds a sink and returns its box. `segment` uses that box to draw the outline.

If parallel models disagree, VIE keeps both answers and asks for a review. Choosing a winner automatically needs evidence from an evaluation first.

## 7.3 States

`queued` → `running` → `completed`, `failed` or `cancelled`.

An analysis fails if a required step fails. Results from finished steps are still kept and shown.

## 7.4 Limits and fallback

- Each call to a model has a time limit: 15 minutes for the local AI and 3 minutes for the online AI. Waiting for its turn does not count, and has its own limit of 6 hours.
- An analysis fails if its photo is not ready within an hour, or is deleted.
- Core checks the expected cost before each step, and stops when the profile's limit would be passed.
- Only the AI service retries provider errors, so retries do not multiply.
- A fallback runs only if the profile names it and it supports the same task. The result says that it was used.
- Cancelling stops steps that have not started. A model call already in progress may still finish and cost money.

---

# 8. Output format

Every analysis returns this format, whichever model ran.

```json
{
  "contract_version": "1.0",
  "id": "0199a3c2-5b1e-7c44-9d0a-3f6e2b7a1c01",
  "status": "completed",
  "profile": { "id": "0199a3c0-1111-7aaa-8bbb-000000000001", "name": "Kitchen check", "version": 3 },
  "images": [
    {
      "id": "0199a3c1-2222-7aaa-8bbb-000000000002",
      "classifications": [
        { "label": "kitchen", "confidence": null, "execution_id": "0199a3c3-3333-7aaa-8bbb-000000000003" }
      ],
      "objects": [
        {
          "id": "0199a3c4-4444-7aaa-8bbb-000000000004",
          "label": "ceiling_fan",
          "attributes": { "condition": "good" },
          "box": { "x": 0.25, "y": 0.12, "width": 0.3, "height": 0.28 },
          "outline": null,
          "confidence": null,
          "execution_id": "0199a3c3-3333-7aaa-8bbb-000000000003"
        }
      ],
      "texts": []
    }
  ],
  "data": { "renovation_priority": "low" },
  "executions": [
    {
      "id": "0199a3c3-3333-7aaa-8bbb-000000000003",
      "task": "detect",
      "model": "gemini-3.8-flash",
      "revision": "gemini-3.8-flash",
      "status": "completed",
      "used_fallback": false
    }
  ],
  "validation": { "schema_valid": true, "rule_violations": [] },
  "review": { "status": "not_required", "reasons": [] },
  "error": null
}
```

- The example shows every part. For now a profile has one task, so `classifications` and `texts` are empty.
- `images`, `classifications`, `objects` and `texts` are the same for every customer.
- `profile.name` is the name of today. `profile.version` is the version that this analysis used.
- `data` is the answer that a person designed in a template. It is `null` for a profile that only finds objects, such as Renovation, and until the analysis is completed.
- Counts come from the list of objects. A model's own count is not trusted when the two differ.
- `confidence` is `null` when the model gives no real score. Never compare scores between models.
- Every answer points to the model call that produced it.
- Corrections are returned separately, and never replace the model's answer.
- What VIE pays the provider is never in the response.

A new optional field does not change `contract_version`. Removing a field or changing its meaning does.

**The answer of a template.** `data` has exactly the names, the order and the kinds of values that the person designed. This is one from the template Vehicle damage:

```json
{
  "vehicle_type": "car",
  "color": null,
  "damages": [
    {
      "part": "front bumper",
      "kind": "dent",
      "severity": "moderate",
      "place": { "x": 0.12, "y": 0.55, "width": 0.2, "height": 0.1 }
    }
  ],
  "looks_drivable": true
}
```

- Every field is always there. It is `null` when the photo does not show it, so the AI does not have to guess. A list with nothing in it is empty.
- Every box also appears in `objects`, so the photo, the list and the 3D view work for each template. The first text or choice next to the box becomes the `label`, here `front bumper`. The other values become `attributes`, here `kind` and `severity`.
- VIE makes sure of the form, not that the answer is right.

---

# 9. Photos

## 9.1 Upload

1. The client asks Core for an upload link.
2. The client sends the file to that link.
3. The client tells Core the upload is complete.
4. The Image service checks and processes the file, then marks it `ready` or `rejected`.

An analysis can be requested before step 4 finishes. It waits, and fails with a clear reason if the photo is rejected.

## 9.2 Checks

- **Formats:** JPEG, PNG, WebP and HEIC. The real content is checked, not the file name.
- **Size:** 20 MB, 50 megapixels and 30,000 pixels on one side at most, to start.
- **Damaged files:** rejected with a reason the user can understand.

iPhones often save photos as HEIC. Sharp's standard build cannot open them, and most browsers cannot show them. The Image service therefore uses libheif-js, a separate decoder with the LGPL-3.0 license. HEIC files use HEVC compression, which has patents. A lawyer must check these before M7.

## 9.3 Copies

| Copy | Use |
|---|---|
| Original | Kept unchanged, and never sent to a model |
| Model copy | Upright, resized, JPEG |
| Display copy | For the web app |
| Thumbnail | For lists |

Location and other hidden details are removed from every copy. The original keeps them, so only people with permission can download it.

## 9.4 Duplicates

VIE saves a fingerprint (SHA-256) of each file. From M5 it compares them within one organization and tells the user about an exact match. It never compares across organizations, because that would reveal what another company uploaded. Similar photos of the same room are not duplicates.

## 9.5 Storage

```ts
import type { Readable } from "node:stream";

type UploadTarget = {
  url: string;
  method: "PUT";
  headers: Record<string, string>;
  expiresAt: Date;
};

interface FileStorage {
  createUploadTarget(input: {
    key: string;
    maxBytes: number;
    expiresInSeconds: number;
  }): UploadTarget;
  createDownloadUrl(input: { key: string; expiresInSeconds: number }): string;
  write(input: { key: string; content: Readable }): Promise<void>;
  read(key: string): Promise<Readable>;
  getInfo(key: string): Promise<{ sizeBytes: number; contentType: string } | null>;
  delete(key: string): Promise<void>;
}
```

- Files are streamed, so a large photo does not fill the memory.
- The database stores a key such as `originals/{organization}/{image}`, never a path or a link.
- Only the Image service uses this interface. Others ask it for a link that expires within minutes.
- Deleting a photo deletes its files first and its record last, so no file stays behind. Finished analyses stay, without the photo.
- A photo whose file never arrived is deleted after a day.
- M2 stores files on the user's computer. M7 adds the hosted version.

---

# 10. Accuracy and review

## 10.1 Correct answers

Accuracy is measured against answers marked by a person, called annotations.

- Write a short guide that defines each label, with examples of difficult cases.
- Two people mark at least 20 of the same photos. If they often disagree, fix the guide first.
- Split photos into **development**, used to improve prompts, and **test**, used only to measure.
- Photos of the same property stay in the same group.

## 10.2 How many photos

| Test photos | If 90% are correct, the true figure is about |
|---|---|
| 80 | 83% to 97% |
| 300 | 87% to 93% |

Fewer than 100 photos is enough to begin M3. Collect at least 300 before promising accuracy to a customer.

Every report shows the number of photos and the range, not only the percentage.

## 10.3 Measures

| Task | Measure |
|---|---|
| `classify` | Percent correct, and results for each label |
| `detect` | Precision, recall and F1, counting a box as right when it overlaps the correct one by at least half |
| `segment` | Overlap between outlines |
| `read_text` | Character errors |
| `extract` | Percent correct for each field |
| Counts | Percent exactly right, and average error |
| All | Cost per photo, time, failures, and how often people correct the result |

Use mean average precision only for models with a real score. It needs scores to rank results, and Gemini does not give reliable ones.

## 10.4 Evaluations

An evaluation runs one profile version on one locked dataset version and saves every result. It uses the same code path as a normal analysis, so it measures what customers will get.

Model answers can vary between runs. Before trusting a small difference, repeat the evaluation.

## 10.5 When a person reviews

A profile can ask for a review when:

- A required answer is missing.
- A rule is broken.
- Two models disagree.
- A model with a tested score is below its limit.
- The photo is part of a random sample.

The random sample is always on, at 5% to start. Without it, VIE would never find the mistakes it is confident about.

## 10.6 Corrections

Reviewers can add, change or remove objects, labels, attributes, text and data fields, then approve or reject the result. VIE records who changed what, and why.

An approved result can be added to a dataset. It goes to the development group unless someone checks it without seeing the model's answer first, because people tend to accept what they are shown.

## 10.7 Improving results

1. Improve instructions, labels or the photo copy sent to the model.
2. Try another model.
3. Add a specialized model for the weak task.
4. Consider training a model, only with enough approved data and permission from its owner.

Corrections do not train Gemini or any other provider's model.

---

# 11. Organizations and permissions

## 11.1 Roles

**Built:** one organization with two roles.

| Action | Admin | User |
|---|---|---|
| Analyze photos, choose the AI for a photo, use templates | Yes | Yes |
| See photos, results and the history | All | Only their own |
| Delete a photo | All | Only their own |
| Make, change and delete templates | Yes | |
| Add, change, activate and delete AI models | Yes | |
| Add people, give a new password, change a role, block | Yes | |

Photos and results from before the login have no owner, so only an admin sees them.

**Still to come,** together with several companies:

| Action | Owner | Admin | Developer | Reviewer | Viewer |
|---|---|---|---|---|---|
| Delete the organization | Yes | | | | |
| Manage members | Yes | Yes | | | |
| Manage API keys and webhooks | Yes | Yes | Yes | | |
| Edit profiles and datasets | Yes | Yes | Yes | | |
| Publish profiles | Yes | Yes | | | |
| Upload and analyze photos | Yes | Yes | Yes | Yes | |
| Review results | Yes | Yes | | Yes | |
| View results | Yes | Yes | Yes | Yes | Yes |

VIE staff have a separate platform role: Super Admin, AI Admin or Support. These roles do not give access to customer photos. Support access needs the customer's permission, a time limit and an audit record.

Roles are a fixed list in code. Custom roles can come later if customers ask.

## 11.2 Keeping companies apart

1. Every customer record has an `organization_id`.
2. The organization comes from the session or API key, never from the request body. The session part is built. There is one organization until M4 is complete.
3. Database code cannot run a customer query without an organization.
4. PostgreSQL Row-Level Security blocks the query again if the code is wrong. It is part of the migration that creates each table.
5. Automatic tests try to read, change and delete another company's data through every endpoint.
6. A request for another company's record gets `404`, so it does not reveal that the record exists. The same is true for the photo or result of another person in the same organization.

---

# 12. Database

Each service has its own database and migrations. IDs are UUIDv7. Every table has `id` and `created_at`, and most have `updated_at`. "Org" means the table has an `organization_id`.

## 12.1 Core: accounts

| Table | Org | Main columns | Unique or indexed | Added in |
|---|---|---|---|---|
| `organizations` | Is the org | name, kind (internal, customer), status, plan_id, photo_retention_days | | M1 |
| `users` | | email, password_hash, name, disabled_at. Not built yet: platform_role, email_verified_at, mfa_secret_encrypted | Unique email | M4, built |
| `sessions` | Yes | user_id, token_hash, expires_at, revoked_at | Unique token_hash, user | M4, built |
| `memberships` | Yes | user_id, role (admin, user) | Unique organization and user | M4, built |
| `photo_owners` | Yes | image_id, user_id | Unique image | M4, built |
| `invitations` | Yes | email, role, token_hash, expires_at, accepted_at | Unique token_hash | M4, not built |
| `api_keys` | Yes | name, prefix, key_hash, scopes, expires_at, revoked_at, last_used_at | Unique prefix | M4, not built |
| `audit_logs` | Optional | actor_type, actor_id, action, resource_type, resource_id, details, ip_address | Organization and time | M4, not built |

`users` and `sessions` have no Row-Level Security, because VIE looks there before it knows the organization. A blocked person has a `disabled_at` and keeps their row, because photos and results point to it.

## 12.2 Core: recognition

| Table | Org | Main columns | Unique or indexed | Added in |
|---|---|---|---|---|
| `recognition_profiles` | Yes | name, description, active_version_id, archived_at | Unique organization and name, without the deleted ones | M2 |
| `profile_versions` | Yes | profile_id, version_number, status, definition, definition_hash, published_by, published_at | Unique profile and number | M2 |
| `analyses` | Yes | profile_version_id, status, ai (local, online), ai_model_id, ai_name, created_by, source, customer_reference, review_status, error_code, provider_cost_micros, started_at, finished_at | Organization and time, organization and status, organization and person | M2, created_by in M4 |
| `analysis_images` | Yes | analysis_id, image_id, position | Unique analysis and image | M2 |
| `analysis_steps` | Yes | analysis_id, step_key, image_id, attempt, status, execution_id, used_fallback, started_at, finished_at | Unique analysis, step, image and attempt | M2 |
| `analysis_results` | Yes | analysis_id, contract_version, result, schema_valid, rule_violations | Unique analysis | M2 |
| `detected_objects` | Yes | analysis_id, image_id, label, attributes, box_x, box_y, box_width, box_height, outline, confidence, execution_id | Analysis, organization and label | M2 |

`analyses.ai_model_id` is the ID of a saved AI in the AI service. `ai_name` is its platform, as it was when the analysis was made. `created_by` is the person who started it, and is empty for an analysis from before the login.

`analysis_results.result` is the exact response customers receive. `detected_objects` holds the same objects as rows for searching and counting. Both are written together.

## 12.3 Core: quality

| Table | Org | Main columns | Unique or indexed | Added in |
|---|---|---|---|---|
| `datasets` | Yes | name, description | Unique organization and name | M3 |
| `dataset_versions` | Yes | dataset_id, version_number, status (draft, locked), content_hash, locked_at | Unique dataset and number | M3 |
| `dataset_items` | Yes | dataset_version_id, image_id, split (development, test), group_key, source_review_id | Unique version and image | M3 |
| `annotations` | Yes | dataset_item_id, type, label, box, value, created_by | Dataset item | M3 |
| `evaluation_runs` | Yes | dataset_version_id, profile_version_id, definition_hash, status, code_version, started_at, finished_at | Organization and time | M3 |
| `evaluation_metrics` | Yes | evaluation_run_id, task, label, metric, value, sample_size, range_low, range_high | Evaluation run | M3 |
| `reviews` | Yes | analysis_id, reasons, status, assigned_to, reviewed_by, reviewed_at | One open review per analysis, organization and status | M6 |
| `corrections` | Yes | review_id, target_type, target_id, action, value_before, value_after, reason, created_by | Review | M6 |

## 12.4 Core: business

| Table | Org | Main columns | Unique or indexed | Added in |
|---|---|---|---|---|
| `plans` | | name, monthly_photo_limit, requests_per_minute, max_running_analyses | Unique name | M5 |
| `usage_records` | Yes | analysis_id, api_key_id, photo_count, occurred_at | Unique analysis, organization and time | M5 |
| `webhooks` | Yes | url, secret_encrypted, events, disabled_at | Organization | M5 |
| `webhook_deliveries` | Yes | webhook_id, event_type, payload, attempt, status, response_code, next_attempt_at | Status and next attempt | M5 |

## 12.5 Image

| Table | Org | Main columns | Unique or indexed | Added in |
|---|---|---|---|---|
| `images` | Yes | status, storage_key, original_name, content_type, size_bytes, width, height, sha256, rejected_reason, delete_after | Organization and time, organization and sha256, delete_after | M2 |
| `image_derivatives` | Yes | image_id, kind (model, display, thumbnail), storage_key, width, height, size_bytes | Unique image and kind | M2 |
| `stored_files`, `stored_file_pieces` | | storage_key, size_bytes, and the content in pieces of 1 MB. Only used with `IMAGE_STORAGE=database` | Unique key | M2 |

## 12.6 AI

| Table | Org | Main columns | Unique or indexed | Added in |
|---|---|---|---|---|
| `models` | | name, provider, license, commercial_use_approved, capabilities | Unique provider and name | M2 |
| `model_deployments` | | model_id, platform, model_identifier, revision, hosting, endpoint, encrypted_key, is_active, customer_photos_allowed, input_price_micros, output_price_micros, requests_per_minute, max_running_calls, health_status, deleted_at | Only one active, only one local | M2 |
| `model_executions` | Yes | deployment_id, idempotency_key, task_type, status, raw_output, output, model_revision, input_tokens, output_tokens, cost_micros, latency_ms, error_type | Unique idempotency_key, organization and time | M2 |

A row in `model_deployments` is one saved AI (5.3). `encrypted_key` is empty when the platform needs no key, and after the AI is deleted.

## 12.7 In every database

| Table | Use | Kept for | Added in |
|---|---|---|---|
| `outbox_messages` | Messages waiting to be sent | 7 days after sending | M2 |
| `processed_messages` | Messages already handled | 30 days | M2 |
| `idempotency_records`, only in Core | Saved answers for repeated requests | 24 hours | M5 |

## 12.8 Rules

- Foreign keys exist only inside one database. An ID from another service has no foreign key, and the code handles a missing record.
- Published profile versions and locked dataset versions cannot change. The database enforces this.
- Money is stored in millionths of a dollar, as whole numbers.
- Prices can change, so each model call saves its cost at the time.
- Use columns for anything that is searched or counted. Use JSON for profile definitions, attributes and raw answers.
- Migrations run as their own step, never when a service starts.

---

# 13. Public API

## 13.1 Rules

- The base path is `/api/v1`.
- Companies use an API key, which is not built yet. The web app uses a session cookie.
- Every address needs a login, except `GET /status`, `GET /auth/me`, `POST /auth/setup` and `POST /auth/login`.
- Slow work answers `202` with an ID.
- Lists use a cursor, not page numbers.
- `POST` requests that create or charge for something accept an `Idempotency-Key` header, so a repeat within 24 hours does not run twice. Added in M5, together with API keys.
- Errors follow the [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) format, with a stable `code`, a clear message and the request ID.
- `429` answers say when to try again.
- The documentation is generated from the same contracts the code uses, at `/api/docs`. A VIE with a public address does not show it.

## 13.2 Endpoints

| Endpoint | Added in |
|---|---|
| `GET /status` | M1 |
| `POST /images`, creates a photo and returns an upload link | M2 |
| `POST /images/:id/complete` | M2 |
| `GET /images/:id`, `DELETE /images/:id` | M2 |
| `POST /analyses`, `GET /analyses`, `GET /analyses/:id` | M2 |
| `GET /ai-models`, `POST /ai-models`, the saved AIs and the platforms | M2 |
| `PATCH /ai-models/:id`, `DELETE /ai-models/:id` | M2 |
| `PUT /ai-models/active`, chooses the AI for new photos | M2 |
| `POST /ai-models/available`, `GET /ai-models/:id/available`, the models on a platform | M2 |
| `GET /recognition-profiles`, the saved profiles and the ready-made ones | After M2 |
| `POST /recognition-profiles` | After M2 |
| `GET /recognition-profiles/:id`, with all its versions | After M2 |
| `PATCH /recognition-profiles/:id`, `DELETE /recognition-profiles/:id` | After M2 |
| `POST /recognition-profiles/:id/rollback`, goes back to another version | After M2 |
| `GET /images` | M5 |
| `POST /datasets`, `GET /datasets`, `GET /datasets/:id` | M3 |
| `POST /datasets/:id/versions`, `POST /datasets/:id/versions/:number/lock` | M3 |
| `POST /datasets/:id/versions/:number/items`, `GET /datasets/:id/versions/:number/items` | M3 |
| `PUT /dataset-items/:id/annotations`, `DELETE /dataset-items/:id` | M3 |
| `POST /evaluations`, `GET /evaluations`, `GET /evaluations/:id` | M3 |
| `GET /auth/me`, who is logged in, or whether VIE has no account yet | M4, built |
| `POST /auth/setup`, makes the first admin. Works only while nobody has an account | M4, built |
| `POST /auth/login`, `POST /auth/logout` | M4, built |
| `POST /auth/password`, changes the own password | M4, built |
| `GET /users`, `POST /users`, `PATCH /users/:id`, only for an admin | M4, built |
| `POST /auth/sign-up`, by invitation until M9 | M4, not built |
| `POST /auth/password-reset`, `POST /auth/password-reset/confirm`, by email | M4, not built |
| `GET /organization`, `PATCH /organization` | M4, not built |
| `POST /invitations`, `GET /invitations`, `DELETE /invitations/:id` | M4, not built |
| `GET /api-keys`, `POST /api-keys`, `DELETE /api-keys/:id` | M4, not built |
| `GET /audit-logs` | M4, not built |
| `GET /models`, `GET /models/:id` | M5 |
| `POST /recognition-profiles/:id/versions`, adds a draft | M5 |
| `PATCH /recognition-profiles/:id/versions/:number`, edits a draft or changes a version's state | M5 |
| `POST /recognition-profiles/:id/versions/:number/publish` | M5 |
| `POST /analyses/:id/cancel` | M5 |
| `GET /usage` | M5 |
| `POST /webhooks`, `GET /webhooks`, `PATCH /webhooks/:id`, `DELETE /webhooks/:id` | M5 |
| `POST /webhooks/:id/test`, `GET /webhooks/:id/deliveries` | M5 |
| `GET /reviews`, `GET /reviews/:id`, `POST /reviews` | M6 |
| `POST /reviews/:id/corrections`, `POST /reviews/:id/approve`, `POST /reviews/:id/reject` | M6 |
| `POST /reviews/:id/add-to-dataset` | M6 |
| `GET /datasets/:id/versions/:number/export` | M6 |
| `POST /auth/mfa/setup`, `POST /auth/mfa/verify` | M7 |
| `DELETE /organization` | M7 |
| `GET /admin/organizations`, `PATCH /admin/organizations/:id` | M7 |
| `GET /admin/deployments`, `PATCH /admin/deployments/:id`, only for health, prices, limits and customer photos allowed | M7 |
| `GET /admin/usage` | M7 |

`/ai-models` replaces `/ai-options`. It also does most of what was planned as admin routes: adding, changing and deleting a deployment, and testing its key. An answer says whether an AI has a key, never the key.

`/users` replaces the planned `/members`. It has no `DELETE`: an admin blocks a person, and their photos and results stay.

`POST /analyses` takes a photo and, if wanted, `ai_model_id` and `profile_id`. Without them it uses the active AI and Renovation.

`PATCH /recognition-profiles/:id` with changed instructions or fields makes a new version, and new analyses use it at once. From M5, a change can be a draft first.

## 13.3 Webhooks

Events: `analysis.completed`, `analysis.failed` and, from M6, `review.completed`.

- VIE signs each webhook with a secret and a time. The documentation shows how to check the signature.
- A webhook contains IDs and status. The company fetches the full result with its API key.
- Failed deliveries are tried again for 24 hours, waiting longer each time.
- Addresses must use HTTPS and must not lead to a private network.

---

# 14. Screens

## 14.1 First release

| Screen | For | Added in |
|---|---|---|
| System status | Development only | M1 |
| Analyze: choose a photo, a template and the AI | Customer | M2, template after M2 |
| Result: the photo with its objects, flat or in 3D, and the same as a list. For a template, the answer in words and as JSON. | Customer | M2, 3D and templates after M2 |
| History: every analyzed photo | Customer | M2 |
| AI models: add an AI and choose the one VIE uses | Admin | M2 |
| Templates: add a ready-made one, make or change your own, go back to an older version | Customer. A user sees and uses them, and only an admin changes them. | After M2 |
| Correct answers and accuracy report | VIE team | M3 |
| Users: add people, roles, new passwords, block | Admin | M4, built |
| Users, more: invitations, organization settings | Customer | M4, not built |
| API keys | Customer | M4, not built |
| Templates, more: drafts, testing, publishing, several steps and rules | Customer | M5 |
| Webhooks | Customer | M5 |
| Usage | Customer | M5 |
| Review | Customer | M6 |
| Organizations | VIE admin | M7 |
| AI models, more: health, prices, limits, customer photos allowed | VIE admin | M7 |
| Usage and cost for all customers | VIE admin | M7 |

That is nine customer screens and three admin screens, plus two that only the VIE team uses. The pages for the login are extra: the first start, the login and changing the password. They are built.

A full comparison lab, billing screens and other admin tools wait until M9. Until then, the M3 report covers model comparison.

## 14.2 Design rules

- Design for phones first, then tablets and computers.
- Every screen has loading, empty and error states.
- Every button does something real. Do not ship mock screens.
- Boxes on a photo also appear as a list, so nobody needs to see colors or use a mouse.
- Show when a result was corrected, and by whom.
- Use plain words, and explain what to do when something fails.
- Build every screen from the same parts. A new screen is one file, with its place in the menu.
- 3D helps to read a result, and never replaces the flat view. It says that height is not a real distance.
- Dragging is never the only way to do something. Respect a person who switched off motion.

The colors, parts and blocks, and how to add a screen, are in [Design](docs/DESIGN.md).

---

# 15. Security and privacy

## 15.1 Security

| Area | Rule |
|---|---|
| Passwords | Argon2id |
| Web sessions | Random token in an HttpOnly, SameSite cookie, which is also Secure when VIE has a public address. The database stores only its hash. |
| Two-step sign-in | Required for VIE staff and organization owners before M7 |
| API keys | Shown once, stored as a hash, limited by scope, and can be revoked |
| Uploads | Checked by content, limited in size, and processed away from the public service |
| Files | Private, opened only through links that expire within minutes |
| Provider keys | Encrypted in the database with AES-256-GCM. Only the AI service has the secret that opens them. Never shown again. |
| Copies of the database | Do not reveal provider keys. Keep the copy of `AI_KEYS_SECRET` in another place. Without it, every key must be added again. |
| Webhooks and custom addresses | HTTPS only, with private networks blocked on every request |
| Instructions in a template | Treated as data. They go only to the AI, their size is limited, and the result has only the fields of the template. |
| Text in photos | Treated as untrusted. Models get no tools or secrets, and their output is checked as data. |
| Audit log | Not built yet. Records sign-ins, permission changes, publishing, keys, deletion and support access |
| Logs | Never contain passwords, keys, file links, photos or full prompts |

## 15.2 Privacy

Photos of homes can show people, addresses and belongings.

- Photos are deleted after 90 days by default. Each organization can choose another period.
- Deleting a photo removes every copy. Results stay, without the photo, unless the organization deletes them too.
- A dataset photo is kept longer only if its organization agrees. A deletion request still wins, and the dataset version is then marked incomplete.
- Deleting an organization removes its data from Core, Image and AI, and Core confirms that each one finished. Backups expire on their own schedule.
- Customers can see which AI providers receive their photos.
- One company's photos never help another company, or train a shared model, without written permission.
- Free AI tiers may use what they receive. Send them only test photos with no people, addresses or documents.

A lawyer must review the terms, the privacy policy and the data agreements before M7.

---

# 16. Reliability and speed

## 16.1 Reliability

- Repeated requests and messages have no extra effect.
- Failed work is retried with longer waits, then moved to a failed list that an administrator can see.
- If a provider keeps failing, the AI service stops calling it for a short time.
- Services finish or hand back current work before stopping.
- Core is ready for requests when PostgreSQL works. Redis being down does not take Core offline.
- Every log line has a request ID, and an analysis ID when there is one.
- From M7, alerts cover failed analyses, waiting work, provider errors, cost and backups.

| Service down | Effect |
|---|---|
| Core | The product is unavailable |
| Image | Uploads fail. Existing results still open, without photos. |
| AI | New analyses wait until their time limit |
| Vision | Profiles that use it fail or use their fallback. Others work. |
| Redis | New work is saved and starts when Redis returns |

## 16.2 Load

Plan for 1,000 to 10,000 photos a day. Ten thousand a day is about 7 a minute on average, so design for peaks of 60 a minute.

| Measure | Target |
|---|---|
| API answer, not counting the analysis | 95% within 500 ms |
| Analysis of one photo | 95% within 60 seconds |
| Availability, after public launch | 99.9% a month |

Provider limits will be reached before VIE's own. Check them before promising a volume to a customer.

One company's large upload must not delay the others. Core sends work for each organization only up to its plan's limit on running analyses.

[Architecture](docs/architecture/ARCHITECTURE.md#growing) lists what to do at larger volumes.

---

# 17. Usage and cost

- Companies are charged by photo analyzed. A failed analysis is not counted.
- Each plan has a monthly photo limit, a request limit and a limit on analyses running at once.
- During the private beta, VIE counts usage and the owner sends invoices. Online payment comes in M9.
- VIE records what it pays for each model call, and only administrators can see it.

Example, assuming 3,000 input and 1,000 output tokens per photo:

| Model | Price per million tokens, input and output | Per photo | 10,000 photos a day |
|---|---|---|---|
| Gemini 3.8 Flash, from 1 January 2027 | $1.50 and $7.50 | $0.0120 | $120 |
| Gemini 3.5 Flash-Lite | $0.30 and $2.50 | $0.0034 | $34 |

By default, one image uses 1,120 input tokens on Gemini 3 models. Output includes the model's thinking, so the real figure may be higher. M3 measures it on real photos. The local AI costs nothing for each photo.

---

# 18. Repository

```text
vie/
├── apps/
│   └── web/
├── services/
│   ├── core/
│   │   ├── prisma/
│   │   ├── src/
│   │   │   ├── modules/
│   │   │   │   ├── accounts/
│   │   │   │   ├── profiles/
│   │   │   │   ├── analyses/
│   │   │   │   ├── reviews/
│   │   │   │   ├── quality/
│   │   │   │   ├── usage/
│   │   │   │   └── webhooks/
│   │   │   ├── main.ts
│   │   │   └── worker.ts
│   │   └── test/
│   ├── image/
│   ├── ai/
│   │   └── src/adapters/
│   │       ├── openai-compatible.ts
│   │       ├── gemini.ts
│   │       └── vision-service.ts
│   └── vision/
├── packages/
│   ├── contracts/
│   ├── service-kit/
│   ├── infrastructure/
│   └── observability/
├── infrastructure/
│   ├── docker/
│   └── deployment/
├── tests/
│   ├── architecture/
│   ├── contract/
│   ├── integration/
│   ├── e2e/
│   └── evaluation/
├── storage/
├── docs/
├── scripts/
├── docker-compose.yml
├── docker-compose.app.yml
├── .env.example
├── package.json
└── pnpm-workspace.yaml
```

| Package | Holds |
|---|---|
| `contracts` | API, message and output formats |
| `service-kit` | Settings, health checks, error format |
| `infrastructure` | Messages, queues, internal calls and their tokens. Later also secrets and email. |
| `observability` | Logs and tracing |

Every module has the shape in [Code structure](docs/architecture/CODE-STRUCTURE.md). Shared packages contain no business rules. Create each folder and interface only when a milestone needs it. `storage/` and model files stay out of git.

---

# 19. Settings

[.env.example](.env.example) lists every setting, with an explanation. The most important ones:

| Setting | Use |
|---|---|
| `WEB_PORT`, `CORE_PORT`, `IMAGE_PORT`, `AI_PORT` | Ports: 3001, 4000, 4001 and 4002 |
| `CORE_URL`, `IMAGE_URL`, `AI_URL` | Where the services find each other |
| `CORE_DATABASE_URL` and the same for Image and AI | The running service. It cannot change the structure of its database. |
| `CORE_MIGRATION_DATABASE_URL` and the same for Image and AI | Only for migrations |
| `REDIS_URL` | Messages and queues |
| `IMAGE_STORAGE` | Where photos are kept: `disk`, or `database` for a server that does not keep its files |
| `IMAGE_STORAGE_DIR` | Folder for photos, only for `disk` |
| `INTERNAL_AUTH_SECRET`, `IMAGE_LINK_SECRET` | Random values that sign internal calls and file links |
| `LOCAL_AI_URL` | The server of the two local AIs. Without it, VIE has no local AI |
| `CORE_PUBLIC_HOST` | The name of a VIE that people open through the internet |
| `CORE_SETUP_PASSWORD` | What a person must know to make the account of the admin. Needed with `CORE_PUBLIC_HOST` |
| `TIME_LIMIT_FACTOR` | From 1 to 10. How much longer the services wait for each other on a slow processor. Normally 1 |
| `VIE_PASSWORD` | Only on Render: becomes `CORE_SETUP_PASSWORD` |
| `OLLAMA_URL` | Ollama on this computer |
| `AI_KEYS_SECRET` | Random value that encrypts the saved keys of AI platforms. Only for the AI service. Never change it, because the saved keys could not be opened. |

- Add each setting in the milestone that needs it.
- A service reads only its own settings, and stops with a clear message if one is missing.
- Keys of AI platforms are not settings. People add them on the page **AI models** (5.3).
- Passwords and secrets are in `.env.local` for development, which git ignores, and in a volume for Docker. VIE creates them. Hosted environments use a secret store.
- PostgreSQL uses port 5433 and Redis uses 6380, because this Mac's usual ports hold another project's data. The web app uses 3001 for the same reason.

---

# 20. Build order

Each milestone ends with something a person can see and test. Do not start the next one while a serious problem is open.

## M1: Foundation

**Result:** one command starts the web app, Core, PostgreSQL and Redis, and a status page shows that they work.

- Workspace, code style, type checks, tests and automatic boundary checks.
- Docker Compose for PostgreSQL and Redis.
- Core with settings, health checks, logs, request IDs and its first migration.
- A web status page that uses Core.

**Done when:**

- A new copy of the project runs by following the README.
- The page shows a failure when PostgreSQL or Redis stops, and recovers when it returns.
- All checks pass, and each one has been seen to fail when it should.

## M2: First analysis

**Result:** upload a photo and see what the AI found, drawn on the photo. A page chooses the AI: one on this computer, or one from another platform.

- Image service: upload, checks, HEIC, copies, local storage.
- AI service: adapters for the OpenAI format and for Gemini, saved AIs with encrypted keys, model call records, customer photo setting.
- Messages and internal tokens between services, a queue for each deployment, and daily cleaning up.
- Core: analyses with one step, output format, a built-in renovation profile.
- Playground, analysis and AI models screens.
- The whole of VIE in Docker, and one file to share it with a test user who has only Docker.

**Done when:**

- JPEG and iPhone HEIC photos both work, and boxes appear in the right place on rotated photos.
- Damaged and fake image files are rejected clearly.
- Stopping any service during an analysis does not lose or repeat it.
- With two copies of every background process running, no message is lost and none has an effect twice.
- A test with two deployments shows that one at its limit does not delay the other.
- A check stops a module from querying another module's tables, and has been seen to fail.
- Real cost and time per photo are recorded.
- With the local AI, no photo leaves the computer.
- An AI can be added and chosen without a code change or a restart, and its key cannot be read in the database, an answer or a log.
- VIE starts from the shared file on an empty computer, and the file holds no keys, settings or photos.

VIE accepts connections only from the computer it runs on, and has one organization. M2 had no login. It came later, as the first part of [M4](#m4-accounts). The one exception is a free [test version on Render](docs/deployment/RENDER.md), for showing VIE with test photos. It asks for one more password when the account of the admin is made, has no local AI, and keeps its photos in PostgreSQL. It does not replace M7.

## New interface, between M2 and M3

The owner decided on December 26, 2026 to add this before M3, because the first screens were too plain and boxes that cover each other were hard to read. M3 to M9 keep their content and order.

**Result:** every screen has the new look, a result can be seen in 3D, and a new screen is one file.

- Shared parts, blocks that load data, and page files that also make the menu.
- The photo of a result in 3D, made by the browser without a new library.
- The five screens of M1 and M2, rebuilt from the shared parts.
- A page for developers that shows every part.

**Done when:**

- Everything that worked in M2 still works.
- The boxes and numbers of a result can be read, flat and in 3D.
- A page and its menu entry appear after adding one file.
- Every screen works on a phone and a computer, in light and dark, with only a keyboard and without motion.

Core, Image, AI and the databases did not change for this.

## Templates, between M2 and M3

The owner approved this on December 28, 2026, so that people can use VIE for any subject before M5. It is the first part of M5. M3 and M4 keep their content and order.

**Result:** a person writes their own instructions, designs the JSON they get back, and uses it on a photo.

- The task `extract` for every AI, and `data` in the result.
- Templates in Core: adding, versions, going back and deleting, and five ready-made ones.
- The page Templates, the choice on the page Analyze, and the answer on the page of a result.

**Done when:**

- The answer has the same names, order and kinds of values as the person designed, and nothing else.
- A new template works without a code change or a restart.
- A bad answer from the AI gives a new try or a clear error, never a broken form.
- An old result still shows its own version after a change.
- Boxes from a template appear on the photo, flat and in 3D.
- Renovation works as before.

## M3: Accuracy test

**Result:** a report shows how accurate each model is on real renovation photos.

- Label guide, tools for marking correct answers, and locked dataset versions.
- Steps that run in parallel.
- Qwen on Groq, added on the page AI models, and optionally a larger local model.
- Evaluations, measures and a comparison report.

**Done when:**

- Targets were agreed before the results were seen.
- At least two models from two providers were compared on the same test photos.
- Running the report again from saved results gives the same numbers.

**Decision:** continue if the targets are met. If not, improve and test again up to twice. If results are still too low, reduce what VIE promises or stop. The owner decides.

## M4: Accounts

**Result:** several companies can use the same system without seeing each other's data.

**Built before M3, on December 29, 2026:**

- The account of the admin at the first start, login, logout, and changing the own password.
- The roles admin and user, which decide who sees which photos and who changes templates and AI models.
- The page Users: an admin adds people, gives a new password, changes a role, and blocks or unblocks.
- Only an admin can add, change and activate an AI.
- Every address of Core needs a login, unless the code says that it is public.

**Not built yet:**

- Several organizations, with their own roles from section 11.1 and their own settings.
- Invitations and sign-up. Now an admin types the first password of a new person.
- Password reset by email. Now an admin gives a new password.
- API keys with scopes.
- Audit log.
- Tests that try to cross between companies on every endpoint.

Two-step sign-in stays in M7.

**Done when:** every cross-company test is blocked by the code, and separately by the database.

## M5: Profiles and public API

**Result:** a company sets up its own recognition and calls it from its own software.

- Already built, as templates: the editor, versions, going back, and custom data fields.
- Drafts, testing and publishing of versions, and rules that check a result.
- Sequential and conditional steps, choosing an AI for each task, fallbacks and cancelling.
- Webhooks, documentation, plans, limits and usage.

**Done when:**

- A developer who has not seen VIE before gets a result using only the documentation.
- A second, non-renovation profile with several steps works without code changes. With one step, this already works.
- Limits and repeated requests behave as documented.

## M6: Review and quality

**Result:** people correct results, and quality is checked before a new version is published.

- Review screen, review rules and random samples.
- Corrections, and adding approved results to datasets.
- Evaluation results shown when publishing.

**Done when:** a correction never changes the model's answer, and a worse profile version is clearly shown as worse before publishing.

## M7: Hosting and private beta

**Result:** three to five invited companies use VIE online.

- Hosting for all services, hosted file storage and a secret store. The [test version on Render](docs/deployment/RENDER.md) is too small for this.
- Backups, monitoring, alerts and error reporting.
- Two-step sign-in, photo deletion rules and organization deletion.
- Admin screens. For AI models: health, prices, limits and customer photos allowed. The rest exists since M2.
- Paid AI account, legal terms and a support process.

**Done when:**

- A backup has been restored successfully.
- A test at 60 photos a minute meets the speed targets.
- A security review has no serious open problems.
- The owner has approved the monthly cost.

## M8: Specialized models

**Result:** weak tasks become more accurate.

- Vision service, and the models chosen by testing.
- GPU hosting, if a model needs it and the owner approves the cost.

**Done when:** each added model beats the current one on the same test photos by enough to justify its cost.

If M3 shows that Gemini cannot find objects well enough, move this milestone before M4.

## M9: Public launch

**Result:** any company can sign up and pay.

- Open sign-up, online payment and protection against abuse.
- Full comparison lab and more admin tools.
- More industries, customers' own AI keys and other requests that beta companies have shown they need.

---

# 21. Testing

| Type | Checks |
|---|---|
| Unit | Rules, conversions, limits, cost and conditions |
| Integration | Real PostgreSQL and Redis, storage, messages |
| Contract | Each service accepts and sends what `contracts` describes |
| Adapter | Saved provider answers, including bad ones. Live tests are separate and optional. |
| Company separation | Attempts to reach another company's data on every endpoint |
| Architecture | No imports between services, no provider libraries outside adapters, no database or framework in business rules, no access to another module's tables |
| End to end | Upload, analyze, view, correct, publish |
| Evaluation | Accuracy on a locked dataset. A slow, paid test, so run it on request. |
| Failure | Stop a service, delay a provider, send a message twice |

Every bug gets a test that fails before the fix.

---

# 22. Development rules

1. Work on one milestone at a time, and get the plan approved before starting it.
2. Read the existing code before changing it, and never overwrite work without checking.
3. Use TypeScript strict mode, and check everything that comes from outside a service.
4. Change databases only through migrations.
5. Never put keys or passwords in code, logs or git.
6. Do not say something works until it has been tested.
7. Update the documents when the design changes.
8. Ask before deleting data, spending money, deploying, downloading models or changing the architecture.

At the end of each milestone, report what was built, files, libraries, migrations, test results, open problems, how to run it, and decisions that changed.

---

# 23. Open decisions

| Decision | Suggestion | Needed by |
|---|---|---|
| HEIC patents | Ask a lawyer about HEVC before VIE goes online | M7 |
| License of the local model | LFM Open License: check its limit for companies before customers use it | M7 |
| Renovation label list | Proposed after looking at the photos | M3 |
| Accuracy targets | Start from section 1.5 and agree them with a likely customer | M3 |
| Hosting provider and budget | Compare AWS with a simpler host | M7 |
| Paid AI account | Gemini, before any customer photo is sent | M7 |
| Photo deletion period | 90 days | M7 |
| Terms and privacy | Review by a lawyer | M7 |
| Price for customers | Set after M3 measures the real cost | M7 |

---

# 24. Changes from version 1

| Version 1 section | What happened | Now in |
|---|---|---|
| 1. Project overview | Kept, with first users, one first industry and measurable targets | 1 |
| 2. Architectural principles | Kept. The single app became four services. | 2, 3 |
| 3. Technology stack | Kept, with versions that work together. Terraform waits for a hosting decision. | 4 |
| 4. Local-first environment | Kept, with separate ports for this Mac | 9.5, 19 |
| 5. Infrastructure interfaces | Corrected. Storage streams files and has expiring links. Job status moved from the queue to the database. Interfaces are added only when needed. | 3.3, 9.5 |
| 6. AWS migration | Moved from last to M7, and AWS is one option. The SQS and Google Cloud versions were removed. | 20 |
| 7. AI providers | Corrected. One general function became five typed tasks. The model list was updated, with licenses. | 5 |
| 8. AI orchestrator | Kept. All four modes use one list of steps. | 7 |
| 9. Recognition profiles | Simplified. Prompts and schemas are part of the profile version. | 6 |
| 10. Image pipeline | Kept, with HEIC support and location removal. Photo groups were removed, because one analysis can include several photos. | 9 |
| 11. AI output | Corrected. It now covers text, outlines, categories, several photos, errors and customer fields. Confidence can be empty. | 8 |
| 12. Accuracy and improvement | Moved from M7 to M3 and M6, with sample sizes, random reviews and suitable measures | 10 |
| 13. Multi-tenant design | Kept. Roles are a fixed list. | 11 |
| 14. Database | Reduced from 43 tables to 31, plus three technical tables in each database. Training tables were removed until needed. | 12 |
| 15. API | Added accounts, members, keys, errors, limits and webhook rules | 13 |
| 16. Dashboards | Reduced from 32 modules to 12 screens for the first release | 14 |
| 17. Comparison lab | A report in M3, and a full lab in M9 | 14, 20 |
| 18. Security | Kept, with privacy rules for photos of homes | 15 |
| 19. Reliability | Kept, with what happens when each service stops | 16 |
| 20. Project structure | Rebuilt for four services | 18 |
| 21. Configuration | Kept, with settings for each service | 19 |
| 22. Roadmap | Reordered so that results, accuracy and hosting come earlier | 20 |
| 23. Testing | Kept, with tests for company separation and failures | 21 |
| 24. Performance | Kept, with peak load | 16.2 |
| 25. Development rules | Shortened | 22 |
| 26. Initial task | Assessment finished. Results are in [Local development](docs/deployment/LOCAL-DEVELOPMENT.md). | |
| 27. Definition of success | Replaced by product targets and a finish line for each milestone | 1.5, 20 |

---

# 25. Sources

Checked on 26 December 2026. Check prices, limits and licenses again before relying on them.

- Gemini: [3.8 Flash](https://aistudio.google.com/docs/models/gemini-3.8-flash), [3.5 Flash-Lite](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite), [prices](https://aistudio.google.com/docs/pricing), [image tokens](https://aistudio.google.com/docs/media-resolution), [boxes](https://aistudio.google.com/docs/image-understanding), [data terms](https://aistudio.google.com/docs/terms)
- Groq: [Qwen 3.8 27B](https://console.groq.com/docs/model/qwen/qwen3.8-27b), [limits](https://console.groq.com/docs/rate-limits), [data](https://console.groq.com/docs/your-data)
- Local AI: [LFM3-VL-2B](https://huggingface.co/LiquidAI/LFM3-VL-2B-GGUF), [llama.cpp](https://github.com/ggml-org/llama.cpp), [Ollama](https://docs.ollama.com/openai)
- Licenses: [RF-DETR](https://github.com/roboflow/rf-detr), [Grounding DINO](https://github.com/IDEA-Research/GroundingDINO), [SAM 3](https://github.com/facebookresearch/sam3/blob/main/LICENSE), [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR), [Ultralytics](https://www.ultralytics.com/license)
- Sharp: [formats](https://sharp.pixelplumbing.com/install), [HEIC](https://sharp.pixelplumbing.com/api-output)
- BullMQ: [production settings](https://docs.bullmq.io/guide/going-to-production), [Amazon ElastiCache](https://docs.bullmq.io/guide/redis-tm-hosting/aws-elasticache)
