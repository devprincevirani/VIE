# Provider abstraction

VIE can change AI providers and hosting providers without changing its business code.

## AI providers

Only the AI service knows about providers. Core names a deployment and a task, and gets back a standard result.

```mermaid
flowchart LR
  Core -->|deployment and task| Run[AI service]
  Run --> Check[Check ability, photo permission and limits]
  Check --> Adapter
  Adapter --> L[Local AI in llama.cpp, or Ollama, Groq, vLLM]
  Adapter --> G[Gemini]
  Adapter --> V[Vision service]
```

The task types and the `VisionModelAdapter` interface are in [section 5.1 of the specification](../../VIE-MASTER-SPECIFICATION.md#51-tasks).

### What differs between providers

| Difference | How VIE handles it |
|---|---|
| Box order and scale | The adapter converts to 0–1 from the top left. Both use 0 to 1000, but Gemini writes `[ymin, xmin, ymax, xmax]` and the local model `[xmin, ymin, xmax, ymax]`. |
| Confidence | `null` unless the model gives a score. The ability list says what kind of score it is. |
| JSON support | Strict where the provider offers it. The output is checked either way. |
| Sending photos | Some accept links and some need the file itself. The adapter reads the model copy and sends what is needed. |
| Limits | Stored for each deployment and applied to its own queue, so all AI workers share them. See [Service boundaries](SERVICE-BOUNDARIES.md#queues-inside-the-ai-service). |
| Outlines | The adapter converts masks to a list of points |

### Before each call

The AI service refuses to continue unless:

1. The deployment is on and healthy.
2. The model supports the task.
3. Customer photos are allowed, or the organization is internal.
4. There is enough time left.

### Adding a provider

1. Use the OpenAI-compatible adapter if the provider supports that format. Otherwise write a new one in `services/ai/src/adapters/`.
2. Add it to the one place that chooses an adapter for a deployment.
3. Save real answers, including errors and badly formed output, and use them in the shared adapter tests.
4. Record the license, data terms, prices and limits.
5. Leave customer photos off until the data terms are checked.
6. Evaluate it on a locked dataset.

### Adding a Hugging Face model

1. Follow the checks in [section 5.5](../../VIE-MASTER-SPECIFICATION.md#55-local-and-hugging-face-models).
2. If the Vision service already supports this kind of model, add its settings. If not, write a small Python class that converts its input and output.
3. Add it to the AI service as a deployment, then evaluate it.

## Other providers

| Interface | On the Mac | Hosted | Added in |
|---|---|---|---|
| Files | Folder on disk | S3 or a compatible service | M2, M7 |
| Messages | BullMQ on Redis | BullMQ on managed Redis | M2 |
| Email | Printed in the console | To be chosen | M4, M7 |
| Secrets | `.env.local` | The host's secret store | M1, M7 |

Each interface has one set of tests that every adapter must pass. Add an interface only when something needs it.
