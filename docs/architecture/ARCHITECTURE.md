# Architecture

How VIE's parts fit together, and why. Requirements are in the [specification](../../VIE-MASTER-SPECIFICATION.md).

**Status:** Core and the web app exist since M1. Image, AI and Vision are still design.

## Overview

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

Arrows show who calls whom. Core, Image and AI also send messages to each other. See [Service boundaries](SERVICE-BOUNDARIES.md).

## Inside a service

| Layer | Contains | May use |
|---|---|---|
| Entry points | HTTP controllers, message handlers | Use cases |
| Use cases | One action each, with permission checks and database transactions | Rules, interfaces |
| Rules | Business rules and types | Nothing outside |
| Adapters | Database, storage, message and provider code | Interfaces, outside libraries |

Core, Image and AI each run `main.ts` for requests and `worker.ts` for background work. Vision only answers requests from AI.

## Decisions

| Decision | Reason | Cost |
|---|---|---|
| Four services | Each has a different workload, security need or language | More setup than one app |
| Accounts, profiles, analyses and reviews stay together in Core | They share data constantly. Splitting them would replace simple queries with network calls. | Core needs strict module rules |
| Core is also the public API | A separate gateway would add a step to every request without solving a current problem | Core must stay available |
| One database per service, on one server | Clear ownership at low cost | No joins between services |
| BullMQ for all messages | One system to learn, run and test | Redis must be set up so it never drops data |
| Messages are saved with the change that caused them | A crash cannot lose a message | An extra table and sender in each service |
| Job status in PostgreSQL | It can be queried, and does not depend on the queue product | The queue screen is not the source of truth |
| Typed AI tasks | Detection, outlining and text reading need different inputs | Each new task type needs a contract change |
| Prompts and schemas inside the profile version | One number identifies everything an analysis used | A shared prompt must be copied between profiles |

## When to reconsider

| Sign | Consider |
|---|---|
| One Core module needs far more capacity than the others | Moving that module to its own service |
| Several teams block each other in Core | Splitting along module lines |
| Redis becomes a limit, or messages must be kept for a long time | Another message system behind the same interface |
