# Architecture

How VIE's parts fit together, and why. Requirements are in the [specification](../../VIE-MASTER-SPECIFICATION.md).

**Status:** Core and the web app exist since M1, Image and AI since M2. Vision is still design.

## Overview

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

Arrows show who calls whom. Core, Image and AI also send messages to each other. See [Service boundaries](SERVICE-BOUNDARIES.md).

## Inside a service

| Layer | Contains | Folder | May use |
|---|---|---|---|
| Entry points | HTTP controllers, message handlers | `http/`, `messages/` | Use cases |
| Use cases | One action each, with permission checks and database transactions | `use-cases/` | Rules, queries, interfaces |
| Rules | Business rules and types | `rules/` | Nothing outside |
| Queries | Reading and writing the module's own tables | `data/` | The database |
| Adapters | Storage, message and provider code | `adapters/`, `packages/infrastructure` | Interfaces, outside libraries |

[Code structure](CODE-STRUCTURE.md) shows a full module, the automatic checks and the design patterns.

Core, Image and AI each run `main.ts` for requests and `worker.ts` for background work. Vision only answers requests from AI.

## Decisions

| Decision | Reason | Cost |
|---|---|---|
| Four services | Each has a different workload, security need or language | More setup than one app |
| Accounts, profiles, analyses and reviews stay together in Core | They share data constantly. Splitting them would replace simple queries with network calls. | Core needs strict module rules |
| Core is also the public API | A separate gateway would add a step to every request without solving a current problem | Core must stay available |
| One database per service, on one server | Clear ownership at low cost | No joins between services |
| BullMQ for all messages | One system to learn, run and test | Redis must be set up so it never drops data |
| One queue inside the AI service for each deployment, and one for both local AIs | A provider at its limit pauses only its own work, and all AI workers share that limit | More queues to watch |
| Messages are saved with the change that caused them | A crash cannot lose a message | An extra table and sender in each service |
| Job status in PostgreSQL | It can be queried, and does not depend on the queue product | The queue screen is not the source of truth |
| Typed AI tasks | Detection, outlining and text reading need different inputs | Each new task type needs a contract change |
| Prompts and schemas inside the profile version | One number identifies everything an analysis used | A shared prompt must be copied between profiles |

## Growing

These volumes are estimates. The load test in M7 gives the first real figures.

| Photos a day | What to do | Code changes |
|---|---|---|
| Up to 10,000 | Run one or two copies of each service | None |
| About 100,000 | Add AI and Image workers, get higher provider limits, use a larger database and a connection pooler | Settings only |
| About 1,000,000 | Give each service its own database server, split the largest tables, and move out the busiest Core module if needed | In one service at a time |

To know how many model calls run at once, multiply photos per minute by seconds per call, then divide by 60. At 60 photos a minute and 20 seconds a call, that is 20 calls.

Growing stays simple as long as services keep nothing important in memory, never join tables across services, and send slow work as messages.

## When to reconsider

| Sign | Consider |
|---|---|
| One Core module needs far more capacity than the others | Moving that module to its own service |
| Several teams block each other in Core | Splitting along module lines |
| Redis becomes a limit, or messages must be kept for a long time | Another message system behind the same interface |
