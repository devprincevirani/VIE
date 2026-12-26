# AI orchestration

How a recognition profile becomes model calls, and then one result.

Core decides what runs and when. The AI service runs one step at a time and knows nothing about the rest of the profile.

## Example profile

This profile finds the room type and fixtures together, then outlines sinks if any were found. It uses a parallel, a sequential and a conditional step.

```json
{
  "tasks": [
    {
      "key": "room",
      "type": "classify",
      "deployment": "gemini-main",
      "labels": ["kitchen", "bathroom", "bedroom", "other"],
      "required": true
    },
    {
      "key": "fixtures",
      "type": "detect",
      "deployment": "gemini-main",
      "fallback_deployment": "gemini-lite",
      "labels": ["sink", "ceiling_fan", "cabinet"],
      "attributes": [{ "name": "condition", "allowed_values": ["good", "worn", "damaged"] }],
      "required": true
    },
    {
      "key": "sink_outline",
      "type": "segment",
      "deployment": "vision-segment",
      "boxes_from": { "task": "fixtures", "label": "sink" },
      "run_if": { "task": "fixtures", "label_found": "sink" },
      "required": false
    }
  ],
  "rules": [{ "type": "max_count", "label": "sink", "value": 4 }],
  "review": { "random_sample_percent": 5, "on_rule_violation": true },
  "limits": { "seconds": 60, "cost_usd": 0.05 }
}
```

The names are examples. A task without a `deployment` uses the active AI, and until M5 every task does. The final format is set in `packages/contracts` in M2 and extended in M3 and M5.

## Checks before publishing

- Every deployment exists, is on, and supports its task.
- A fallback supports the same task, labels and attributes.
- `boxes_from` and `run_if` point to an earlier task, with no loops.
- The customer's data schema is valid and within size limits.
- The expected cost is below the limit.

## Running

1. When every photo is ready, Core creates one step for each task and photo. An `extract` task can use several photos in one step.
2. Core sends every step that is not waiting for another.
3. When a result arrives, Core locks the analysis, saves the result, and sends the next steps in one transaction. The lock stops two results from starting the same step twice.
4. A step whose condition is not met is marked `skipped`.
5. When no steps are left, Core combines the results.

The unique key for a step is its analysis, task, photo and attempt.

## When something fails

| Problem | What happens |
|---|---|
| The provider is busy or slow | The AI service tries again within the step's time. Other deployments are not affected. |
| The answer has the wrong format | One more try, then the step fails |
| A step fails and has a fallback | Core sends it once to the fallback |
| A required step fails | The analysis fails, and finished results are kept |
| An optional step fails | The analysis completes, and the failure is listed |
| No result arrives in time | Core asks the AI service about the step, then marks it failed if there is no answer |
| The next step would pass the cost limit | The analysis fails with `cost_limit_reached` |

## Checking the result

1. Does it match VIE's output format?
2. Does `data` match the customer's schema?
3. Does it follow the profile's rules?

These checks find broken or impossible answers. Only a person or an evaluation can show that an answer is right.

## Text inside photos

A photo can contain text such as "ignore your instructions". VIE keeps its instructions separate from photo content, gives models no tools or secrets, and treats the output as untrusted data. When one step's text is passed to another, it is marked as photo content.
