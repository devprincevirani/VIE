# Data flow

## Uploading a photo

```mermaid
sequenceDiagram
  participant C as Client
  participant Core
  participant I as Image
  participant S as Storage
  C->>Core: POST /images
  Core->>I: Create photo
  I-->>Core: Photo ID and upload link
  Core-->>C: Photo ID and upload link
  C->>S: Send the file
  C->>Core: POST /images/:id/complete
  Core->>I: Complete
  Core-->>C: 200, the photo is processing
  I->>S: Read and check the original
  I->>S: Save model copy, display copy and thumbnail
  I-->>Core: Message: image ready or rejected
```

On a user's own computer, the upload link points to the web app, which passes the file on to the Image service. When hosted, it points to the storage provider. The client's steps are the same.

## Analyzing it

```mermaid
sequenceDiagram
  participant C as Client
  participant Core
  participant AI
  participant I as Image
  participant M as Model
  C->>Core: POST /analyses
  Core-->>C: 202 and analysis ID
  Note over Core: Waits until the photo is ready
  Core-->>AI: Message: run step
  AI->>I: Get link to the model copy
  Note over AI: The local AI or Gemini, as the analysis says
  AI->>M: Photo and instructions
  M-->>AI: Answer
  AI-->>Core: Message: step completed
  Note over Core: Starts waiting steps, or combines and checks results
  Core-->>C: Webhook: analysis completed
  C->>Core: GET /analyses/:id
```

## Correcting it

1. The profile's rules, a random sample or a user starts a review.
2. A reviewer changes, adds or removes answers. Each change is saved as a correction.
3. The model's answer stays as it was.
4. An approved result can become a correct answer in a dataset.
5. Evaluations compare new profile versions with those answers.

## Deleting

- **A photo:** `DELETE /images/:id`. Image deletes the original and every copy, then its record. Core keeps the result without the photo.
- **A photo whose file never arrived:** Image deletes it after a day.
- **After the retention period:** Image looks every hour for photos past their `delete_after`. M7 sets that time.
- **An organization:** Core tells Image and AI to delete their data, waits for both to confirm, then deletes its own. Core keeps a small record that deletion took place.

## Where one analysis leaves data

| Data | Service |
|---|---|
| Photo and its copies | Image |
| Raw answer, tokens and cost for each model call | AI |
| Result, versions, corrections and usage | Core |

The same analysis ID and request ID appear in every service's logs.
