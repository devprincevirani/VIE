# Service boundaries

What each service owns, how they talk, and what happens when one stops.

## Ownership

| Service | Port | Database | Owns |
|---|---|---|---|
| Core | 4000 | `vie_core` | Public API, accounts, profiles, analyses, reviews, datasets, usage, webhooks |
| Image | 4001 | `vie_image` | Photos, copies and stored files |
| AI | 4002 | `vie_ai` | Models, deployments, provider keys, model calls |
| Vision | 8000 | None | Running Hugging Face and other Python models |

Only Core is public. The exception is short-lived file links: they point to the Image service on the Mac, and to the storage provider when hosted.

## Internal HTTP calls

| Caller | Target | Call | Purpose |
|---|---|---|---|
| Core | Image | `POST /internal/v1/images` | Create a photo and its upload link |
| Core | Image | `POST /internal/v1/images/:id/complete` | Start processing |
| Core | Image | `GET /internal/v1/images`, `GET /internal/v1/images/:id` | Details and display links |
| Core | Image | `DELETE /internal/v1/images/:id` | Delete a photo |
| Core | AI | `GET /internal/v1/deployments` | What each model can do |
| Core | AI | `GET /internal/v1/executions/:id` | Check a step whose message is late |
| AI | Image | `POST /internal/v1/images/links` | Links to the model copies |
| AI | Vision | `POST /v1/run` | Run a Python model |

## Messages

Each service has one BullMQ queue. A message name starts with its receiver.

| Message | From | To | Contains |
|---|---|---|---|
| `core.image-ready.v1` | Image | Core | Image ID, size |
| `core.image-rejected.v1` | Image | Core | Image ID, reason |
| `ai.run-step.v1` | Core | AI | Step, deployment, task, image IDs, time limit |
| `ai.cancel-step.v1` | Core | AI | Step |
| `core.step-completed.v1` | AI | Core | Step, execution ID, output, cost |
| `core.step-failed.v1` | AI | Core | Step, execution ID, error type |
| `image.delete-organization.v1` | Core | Image | Organization |
| `ai.delete-organization.v1` | Core | AI | Organization |
| `core.organization-data-deleted.v1` | Image, AI | Core | Organization, service |

Every message also has an ID, a time, an organization ID and a request ID. Messages never contain photos, file links or keys.

## Reliable delivery

1. The sender saves the message in `outbox_messages`, in the same transaction as its own change.
2. A background process adds it to the receiver's queue, then marks it sent.
3. The receiver saves the message ID in `processed_messages`, in the same transaction as its own change.
4. If the ID is already there, the receiver does nothing.
5. A message that keeps failing moves to a failed list, where an administrator can retry it.

A model call cannot be part of a database transaction. The AI service therefore saves the call as started, using the step as a unique key, before it contacts the provider. After a crash, a step may be paid for twice, but only one result is kept.

## Internal tokens

Each call has a signed token that lasts 60 seconds. It names the calling service, the target service, the organization, the user or API key, and the request ID.

M2 uses one shared secret. Before hosting in M7, each service gets its own key pair, so one compromised service cannot pretend to be another.

## When a service stops

| Stopped | Effect |
|---|---|
| Core | The product is unavailable |
| Image | Uploads fail. Existing results open without photos. Running analyses retry until their time limit. |
| AI | New analyses wait until their time limit |
| Vision | Profiles that use it fail or use their fallback |
| Redis | New work stays in the database and is sent when Redis returns |

## Changing a contract

Adding an optional field is safe. For anything else, add a new version, move every sender, and then remove the old one.
