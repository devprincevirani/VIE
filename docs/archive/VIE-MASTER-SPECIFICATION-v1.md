# VIE — Vision Intelligence Engine
## Master Project Specification & Claude Code Development Instructions

**Project:** Vision Intelligence Engine (VIE)  
**Product type:** Multi-tenant, multi-AI, cloud-independent image intelligence SaaS  
**Development approach:** Local-first, cloud-ready  
**Initial AI provider:** Google Gemini API  
**Future infrastructure:** AWS, Google Cloud, Azure or other providers  
**Initial development environment:** macOS  
**Architecture:** Modular monolith + background workers + provider adapters

---

# 1. PROJECT OVERVIEW

## 1.1 Product vision

Build a general-purpose AI-powered image intelligence platform called **Vision Intelligence Engine (VIE)**.

Tagline:

"Every image has information. VIE makes it usable."

VIE should allow applications, organizations and external customers to upload images, configure AI models, recognize image contents, extract structured information, validate predictions and improve recognition accuracy through human feedback.

VIE must not depend on one AI provider or one computer vision model.

It must support multiple AI providers, open-weight models, specialized vision models and future custom-trained models.

## 1.2 Main objectives

1. Build a general-purpose image intelligence platform.
2. Support multiple AI providers and vision models.
3. Allow customers to configure their own recognition profiles.
4. Allow customers to select approved AI models for different tasks.
5. Support single-model, parallel, sequential and conditional model execution.
6. Produce standardized JSON responses regardless of the underlying model.
7. Allow human reviewers to correct AI predictions.
8. Use verified corrections for evaluation and model improvement.
9. Provide model comparison and accuracy measurement.
10. Provide APIs for external application integrations.
11. Support multi-tenant SaaS architecture.
12. Run the complete development environment locally.
13. Make future AWS migration straightforward without rewriting core business logic.

## 1.3 Initial use cases

VIE must be general-purpose, not renovation-specific.

Potential industries:

- Home renovation.
- Construction.
- Real estate.
- Retail.
- Manufacturing.
- Product recognition.
- Quality inspection.
- General image analysis.

Renovation Intelligence should eventually be implemented as one application or recognition profile using VIE.

Do not hardcode renovation-specific business rules into the core recognition engine.

---

# 2. IMPORTANT ARCHITECTURAL PRINCIPLES

Claude Code must follow these principles throughout development.

### Rule 1: Local-first development

The entire application must run on the developer's local Mac.

No AWS account, cloud infrastructure or paid cloud hosting should be required to run the core development environment.

External AI APIs such as Gemini may require an internet connection and their own API credentials.

### Rule 2: Cloud-independent architecture

The application must not depend directly on AWS, Google Cloud or any other infrastructure provider.

All infrastructure integrations must use interfaces and interchangeable adapters.

### Rule 3: AI-provider independence

The recognition engine must not depend directly on Gemini or any single AI provider.

All AI integrations must implement common interfaces.

### Rule 4: Multi-tenant architecture

Multiple organizations must be able to use VIE independently.

Every customer-owned resource must be associated with an organization.

### Rule 5: Version everything

Version recognition profiles, prompts, schemas, model configurations and evaluation datasets.

Every analysis must record the exact versions used.

### Rule 6: Human feedback is not automatic model training

Human corrections must be stored as verified feedback and used for evaluation.

Fine-tuning or training must only happen through an explicitly supported training workflow.

### Rule 7: Avoid premature complexity

Start with a modular monolith and separate background workers.

Do not start with dozens of microservices or Kubernetes.

### Rule 8: Production-quality foundations

Use typed contracts, database migrations, validation, automated tests, structured logging and secure configuration from the beginning.

---

# 3. TECHNOLOGY STACK

Use the following recommended stack.

| Layer | Technology |
|---|---|
| Frontend | Next.js + TypeScript |
| UI | Tailwind CSS + reusable component system |
| Backend | NestJS + TypeScript |
| API | REST API |
| Database | PostgreSQL |
| ORM | Prisma |
| Queue | Redis + BullMQ |
| Image processing | Sharp |
| AI orchestration | Custom TypeScript orchestration layer |
| AI validation | Zod + JSON Schema |
| Local model runtime | Ollama where compatible |
| Python vision services | Python + FastAPI |
| Model libraries | PyTorch + Transformers |
| AI provider | Gemini initially |
| Local containers | Docker + Docker Compose |
| Testing | Vitest + Playwright |
| Monitoring | OpenTelemetry + Sentry |
| Logging | Structured application logging |
| CI/CD | GitHub Actions |
| Infrastructure as code | Terraform |

Use pnpm workspaces for monorepo management.

Do not install unnecessary dependencies without a clear architectural reason.

---

# 4. LOCAL-FIRST DEVELOPMENT ENVIRONMENT

Initially, everything must run locally.

## 4.1 Local services

| Service | Local implementation |
|---|---|
| Frontend | Next.js |
| Backend | NestJS |
| Background worker | Node.js worker |
| Database | PostgreSQL |
| Queue | Redis + BullMQ |
| Image storage | Local filesystem |
| AI | Gemini API |
| Local models | Ollama and Python model services |
| Configuration | Environment variables |
| Containers | Docker Compose |

Suggested local URLs:

- Frontend: http://localhost:3000
- Backend: http://localhost:4000
- API documentation: http://localhost:4000/api/docs
- PostgreSQL: localhost:5432
- Redis: localhost:6379
- Ollama: localhost:11434

Ports may be changed if already occupied.

## 4.2 Hardware awareness

Before recommending or installing local AI models:

1. Inspect the Mac processor.
2. Inspect available RAM.
3. Inspect available storage.
4. Check operating system compatibility.
5. Check whether the model supports the hardware.
6. Estimate model memory requirements.

Do not assume that every model can run on the local machine.

For limited hardware, use Gemini API for image understanding and use smaller local models only when practical.

Do not automatically download large model weights.

## 4.3 Local storage

Use a configurable storage directory.

Example:

```text
storage/
├── originals/
├── processed/
├── thumbnails/
├── temporary/
└── exports/
```

Never hardcode absolute local file paths into business logic or database records.

Use logical object keys.

---

# 5. CLOUD-INDEPENDENT INFRASTRUCTURE ARCHITECTURE

This is a critical requirement.

VIE must support local development today and AWS migration later.

## 5.1 Infrastructure abstraction

Create interfaces for:

- Storage.
- Queue.
- Cache.
- Secrets.
- Monitoring.
- Email delivery.
- Event publishing.

Business modules must depend on interfaces rather than infrastructure SDKs.

## 5.2 Storage interface

Example:

```ts
export interface StorageProvider {
  upload(input: {
    key: string;
    file: Buffer;
    contentType: string;
  }): Promise<{
    key: string;
    url?: string;
  }>;

  getSignedUrl(key: string): Promise<string>;

  download(key: string): Promise<Buffer>;

  delete(key: string): Promise<void>;

  exists(key: string): Promise<boolean>;
}
```

Implement:

- LocalStorageAdapter.
- S3StorageAdapter.
- GCSStorageAdapter.

The local adapter should work immediately.

AWS and Google Cloud adapters can be implemented later.

## 5.3 Queue interface

Create a common queue abstraction.

Required capabilities:

- Add job.
- Schedule job.
- Retry failed job.
- Get job status.
- Cancel job where supported.
- Handle duplicate deliveries.
- Dead-letter handling.
- Job priority where supported.

Initial implementation:

BullMQ + Redis.

Future implementation:

Amazon SQS adapter.

Important: SQS and BullMQ have different delivery, ordering and scheduling behavior. Implement provider-specific behavior behind the abstraction and test each adapter.

## 5.4 Cache interface

Initial implementation:

Redis.

Future implementation:

Amazon ElastiCache or another Redis-compatible service.

## 5.5 Secrets interface

Local:

Environment variables and an untracked local secrets file.

Future:

AWS Secrets Manager or Google Secret Manager.

Never expose provider credentials to frontend code.

## 5.6 Monitoring interface

Use OpenTelemetry for instrumentation.

Local:

Console and local trace collection.

Future:

CloudWatch, AWS X-Ray or other compatible observability systems.

---

# 6. FUTURE AWS MIGRATION ARCHITECTURE

Prepare the architecture for the following future mappings.

| Local | Future AWS |
|---|---|
| Local filesystem | Amazon S3 |
| PostgreSQL | Amazon RDS PostgreSQL |
| Redis | Amazon ElastiCache |
| BullMQ | Amazon SQS adapter |
| Next.js application | ECS Fargate or suitable hosting |
| NestJS API | ECS Fargate |
| Background workers | ECS Fargate |
| Docker images | Amazon ECR |
| Secrets | AWS Secrets Manager |
| Logs | Amazon CloudWatch |
| CDN | CloudFront |
| Infrastructure | Terraform |

Use Dockerfiles for the frontend, backend and worker.

Create Terraform modules for future AWS infrastructure.

Do not require Terraform or AWS credentials for normal local development.

Do not implement AWS infrastructure immediately unless needed for an isolated adapter test.

---

# 7. MULTI-AI PROVIDER ARCHITECTURE

This is the central feature of VIE.

Build three independent components:

1. Model Registry.
2. Provider Adapter System.
3. AI Orchestrator.

## 7.1 Model Provider Interface

All AI integrations must follow a common contract.

Example:

```ts
export interface VisionModelAdapter {
  provider: string;
  modelId: string;

  getCapabilities(): Promise<ModelCapability[]>;

  analyze(input: {
    images: ImageInput[];
    prompt: string;
    schema?: object;
    options?: Record<string, unknown>;
  }): Promise<ModelResult>;

  healthCheck(): Promise<HealthStatus>;
}
```

Define proper types for ImageInput, ModelResult, ModelCapability and HealthStatus.

Do not use `any` unnecessarily.

## 7.2 Initial AI providers

Implement the providers in this order.

### Primary provider

Google Gemini API.

Use it for:

- General image understanding.
- Scene interpretation.
- Classification.
- Visual attributes.
- Structured JSON extraction.

### Open-weight vision models

Evaluate:

- Qwen2.5-VL.
- Gemma 3.
- LLaVA.
- Florence-2.

Use Ollama where the model and runtime are compatible. Use a separate Python model-serving adapter where necessary.

### Specialized computer vision models

Evaluate:

- Grounding DINO for text-guided object detection.
- YOLO or RF-DETR for object detection.
- SAM 2 for segmentation.
- PaddleOCR for text extraction.

Do not require every model to run for every image.

### Future providers

Design interfaces to support:

- OpenAI vision models.
- Hugging Face inference providers.
- Custom HTTP inference endpoints.
- Self-hosted vLLM services.
- Other compatible AI providers.

## 7.3 Model Registry

Create a registry of approved model definitions and deployments.

Store:

- Model name.
- Provider.
- Model identifier.
- Model revision.
- Deployment identifier.
- Model type.
- Supported tasks.
- Input formats.
- Output formats.
- Maximum image size.
- Supported batch size.
- Hosting type.
- Endpoint configuration reference.
- Credentials reference.
- Pricing information.
- License information.
- Commercial-use approval.
- Health status.
- Evaluation results.

Distinguish a model definition from its deployment.

The same model can have multiple deployments.

Never store plaintext API secrets in the database.

---

# 8. AI ORCHESTRATOR

Build a configurable AI orchestration engine.

It must support four execution modes.

## 8.1 Single model

Run one selected model.

Example:

Gemini → Final result.

## 8.2 Sequential models

Run one model after another.

Example:

Grounding DINO → SAM 2 → Result normalizer.

## 8.3 Parallel models

Run multiple models against the same input.

Example:

Gemini + Qwen → Comparison → Evaluation.

## 8.4 Conditional routing

Select a model depending on the task or result.

Example:

Image classification → If text exists, run OCR → If segmentation is required, run SAM 2.

## 8.5 Orchestration requirements

- Configurable model selection.
- Timeout handling.
- Retry policies.
- Provider rate-limit handling.
- Fallback policies.
- Cost tracking.
- Execution tracing.
- Model health checks.
- Cancellation where supported.
- Result aggregation.
- Standardized error handling.

Never assume model confidence values are comparable across different providers.

Use evaluation datasets to calibrate confidence thresholds.

Never silently switch to a fallback model that cannot satisfy the required output contract.

---

# 9. RECOGNITION PROFILE SYSTEM

Customers must be able to configure their own recognition profiles.

A recognition profile defines how VIE analyzes images.

Example:

Profile: Home Renovation Analysis.

| Task | Model |
|---|---|
| Room classification | Gemini |
| Object detection | Grounding DINO |
| Object segmentation | SAM 2 |
| Text extraction | PaddleOCR |
| Final interpretation | Gemini |

Another customer can create a retail profile with completely different models.

## Profile settings

- Profile name.
- Description.
- Industry.
- Recognition tasks.
- Selected models.
- Model execution strategy.
- Prompt configuration.
- Input requirements.
- Output schema.
- Confidence thresholds.
- Human review policy.
- Retry policy.
- Cost limit.
- Rate limit.
- Active status.

## Versioning

Never overwrite a published profile.

Use:

- Draft.
- Testing.
- Published.
- Archived.

Each published profile must have an immutable version.

Every analysis must record its profile version.

Support rollback to previous published versions.

---

# 10. IMAGE PROCESSING PIPELINE

Create an independent image-processing module.

Responsibilities:

1. Upload validation.
2. File type verification.
3. File size validation.
4. Image dimension verification.
5. Corrupt image detection.
6. EXIF orientation correction.
7. Image resizing.
8. Thumbnail creation.
9. Optional image compression.
10. Image hashing.
11. Duplicate detection.
12. Image grouping.
13. Temporary file cleanup.

Use Sharp initially.

Keep original images unchanged.

Store processed images as separate derivatives.

Use content hashes to help identify duplicate uploads.

Do not automatically assume two different images are duplicates merely because they show the same room.

---

# 11. STANDARDIZED AI OUTPUT

All providers must return a result that can be normalized into the VIE output contract.

Example:

```json
{
  "analysis_id": "analysis_123",
  "status": "completed",
  "profile_version": 3,
  "image": {
    "id": "image_123"
  },
  "detections": [
    {
      "object_id": "object_001",
      "label": "ceiling_fan",
      "attributes": {
        "condition": "good",
        "quantity": 1
      },
      "confidence": 0.94,
      "bounding_box": {
        "x": 0.25,
        "y": 0.12,
        "width": 0.30,
        "height": 0.28
      },
      "source_model": "grounding-dino"
    }
  ],
  "quality": {
    "schema_valid": true,
    "requires_review": false
  }
}
```

Requirements:

- Use JSON Schema for output validation.
- Use normalized coordinates from 0 to 1.
- Track source model and model version.
- Preserve raw model output.
- Preserve normalized output.
- Preserve human corrections separately.
- Validate business rules independently of model output.
- Never treat schema validity as proof of visual accuracy.

---

# 12. AI ACCURACY AND CONTINUOUS IMPROVEMENT

VIE must include an evaluation and feedback system.

## 12.1 Human review

Reviewers must be able to:

- View the original image.
- View AI detections.
- Inspect bounding boxes.
- Edit labels.
- Correct object counts.
- Correct attributes.
- Add missing objects.
- Remove incorrect detections.
- Approve results.
- Reject results.
- Add correction reasons.

## 12.2 Dataset management

Store verified examples in datasets.

Support:

- Dataset creation.
- Dataset versioning.
- Dataset item management.
- Annotation management.
- Train, validation and test splits.
- Dataset export.
- Dataset access permissions.

Never mix one customer's private images into another customer's dataset without explicit permission.

## 12.3 Evaluation system

Support:

- Model comparison.
- Profile comparison.
- Prompt comparison.
- Precision.
- Recall.
- F1 score.
- Mean average precision.
- Intersection over Union.
- Object-count accuracy.
- Classification accuracy.
- JSON schema validity.
- Processing latency.
- Cost per image.
- Human correction rate.

Evaluation results must be saved and reproducible.

Use a held-out test dataset to prevent overfitting.

## 12.4 Model improvement

Support two improvement paths.

Path A: Prompt and profile improvement.

Path B: Fine-tuning or custom model training when supported and justified.

Do not assume Gemini API corrections automatically train Gemini.

Do not build an automatic training system before the platform has sufficient verified data.

---

# 13. MULTI-TENANT SAAS ARCHITECTURE

Support multiple organizations.

Each organization must have independent:

- Users.
- Applications.
- API keys.
- Images.
- Recognition profiles.
- Prompts.
- Schemas.
- Analysis jobs.
- Results.
- Reviews.
- Datasets.
- Usage records.

Every tenant-owned database record must have an organization association, directly or through a rigorously enforced parent relationship.

Use PostgreSQL Row-Level Security as defense-in-depth.

Implement tenant-scoped repository access.

Never rely only on frontend filtering for tenant security.

## Roles

Platform roles:

- Super Admin.
- AI Administrator.
- Support Administrator.

Organization roles:

- Owner.
- Admin.
- Developer.
- Reviewer.
- Viewer.

Use RBAC and resource-level permission checks.

---

# 14. DATABASE DESIGN

Use PostgreSQL with Prisma migrations.

Create the database schema in logical modules.

## Main entities

### Identity and organizations

- organizations
- users
- memberships
- roles
- permissions
- applications
- api_keys

### Image management

- images
- image_derivatives
- image_groups
- image_metadata

### AI providers and models

- providers
- provider_credentials
- model_catalog
- model_deployments
- deployment_capabilities

### Recognition

- recognition_profiles
- profile_versions
- recognition_tasks
- output_schemas
- schema_versions
- prompts
- prompt_versions

### Processing

- analysis_jobs
- analysis_images
- model_executions
- analysis_results
- detected_objects

### Feedback

- reviews
- corrections
- annotations

### Dataset and evaluation

- datasets
- dataset_versions
- dataset_items
- evaluation_runs
- evaluation_metrics

### Training

- training_jobs
- trained_model_versions

### Operations

- webhooks
- webhook_deliveries
- usage_records
- audit_logs
- idempotency_records

Design proper relationships, indexes, unique constraints, foreign keys and tenant-scoped access.

Do not put all recognition output into unstructured JSON fields. Use structured relational records for frequently queried entities and JSON fields where flexible model attributes are necessary.

---

# 15. API DESIGN

Use versioned REST APIs.

Base path:

`/api/v1`

## Image APIs

- POST /images/upload-url
- POST /images/complete
- GET /images
- GET /images/:id
- DELETE /images/:id

## Analysis APIs

- POST /analyses
- GET /analyses
- GET /analyses/:id
- POST /analyses/:id/cancel

## Model APIs

- GET /models
- GET /models/:id
- GET /providers
- POST /providers/:id/test

## Recognition profile APIs

- POST /recognition-profiles
- GET /recognition-profiles
- GET /recognition-profiles/:id
- POST /recognition-profiles/:id/versions
- POST /recognition-profiles/:id/publish
- POST /recognition-profiles/:id/rollback

## Review APIs

- POST /reviews
- GET /reviews
- POST /reviews/:id/corrections
- POST /reviews/:id/approve

## Dataset and evaluation APIs

- POST /datasets
- GET /datasets
- POST /evaluations
- GET /evaluations/:id

## Usage and webhooks

- GET /usage
- POST /webhooks
- GET /webhooks

API requirements:

- API key authentication.
- Scoped permissions.
- Request validation.
- Pagination.
- Filtering.
- Rate limiting.
- Idempotency.
- Standardized error responses.
- OpenAPI documentation.
- Webhook signature verification.

Long-running analysis must be asynchronous.

Return a job ID and status endpoint instead of holding the HTTP request open during model execution.

---

# 16. DASHBOARD REQUIREMENTS

Build two main dashboard experiences.

## 16.1 Platform Super Admin

Modules:

1. Overview.
2. Organizations.
3. Users.
4. AI Providers.
5. Model Registry.
6. Model Deployments.
7. Model Health.
8. Recognition Templates.
9. Prompt Management.
10. Schema Management.
11. Dataset Management.
12. Evaluation and Benchmarks.
13. Usage Analytics.
14. Billing Foundation.
15. Audit Logs.
16. System Settings.

## 16.2 Customer Dashboard

Modules:

1. Overview.
2. Applications.
3. API Keys.
4. Images.
5. Analysis History.
6. Recognition Profiles.
7. Model Configuration.
8. Prompt Configuration.
9. Output Schemas.
10. AI Playground.
11. Human Review.
12. Datasets.
13. Evaluation Results.
14. Webhooks.
15. API Documentation.
16. Usage and Billing.

## 16.3 UI/UX requirements

- Mobile-first responsive design.
- Professional SaaS dashboard.
- Clear information hierarchy.
- Consistent design system.
- Reusable components.
- Accessible forms.
- Helpful loading and empty states.
- Clear error feedback.
- Minimal unnecessary reading.
- Avoid cluttered screens.
- Avoid generic AI-generated-looking dashboard designs.

Do not build every screen as a static mockup.

All functional controls must connect to real backend behavior.

---

# 17. MODEL COMPARISON LAB

Build a dedicated AI Model Comparison Lab.

Purpose:

Allow administrators and authorized customers to upload the same image and compare outputs from multiple approved models.

Features:

1. Upload one or more test images.
2. Select multiple models.
3. Select recognition tasks.
4. Execute models in parallel.
5. Display normalized results side by side.
6. Show raw output for administrators.
7. Compare detection labels and counts.
8. Compare bounding boxes.
9. Compare latency.
10. Compare estimated cost.
11. Compare results against verified ground truth.
12. Save comparison runs.
13. Export evaluation results.

Do not call a model more accurate simply because it returns a higher confidence score.

Use human-verified results and appropriate task-specific metrics.

---

# 18. SECURITY REQUIREMENTS

Implement security from the beginning.

- Password hashing using a modern secure password hashing algorithm.
- Secure session management.
- MFA for privileged accounts.
- RBAC.
- Tenant isolation.
- Database RLS.
- Private image storage.
- Expiring signed URLs.
- Encrypted credentials.
- Secret management abstraction.
- Request validation.
- Rate limiting.
- Audit logs.
- Retention policies.
- Deletion workflows.
- Backup and recovery.
- Secure webhook verification.

Treat image content, OCR text and embedded instructions as untrusted input.

AI prompts must not allow uploaded images to override system instructions or access secrets.

Do not use customer data for shared model training without explicit permission.

---

# 19. OBSERVABILITY AND RELIABILITY

Implement:

- Structured logs.
- Request IDs.
- Analysis IDs.
- Model execution IDs.
- Distributed tracing.
- Error reporting.
- Queue monitoring.
- Provider health monitoring.
- Usage monitoring.
- Cost tracking.
- Worker failure tracking.

Support:

- Retries with exponential backoff.
- Dead-letter handling.
- Provider timeouts.
- Circuit breakers.
- Idempotent jobs.
- Graceful worker shutdown.
- Cancellation where possible.

Track every model execution, including failed attempts and fallback decisions.

---

# 20. PROJECT STRUCTURE

Use this monorepo structure.

```text
vision-intelligence-engine/
│
├── apps/
│   ├── web/
│   │   ├── app/
│   │   ├── components/
│   │   ├── features/
│   │   ├── hooks/
│   │   └── lib/
│   │
│   ├── api/
│   │   ├── src/
│   │   │   ├── modules/
│   │   │   ├── common/
│   │   │   ├── config/
│   │   │   └── main.ts
│   │   └── test/
│   │
│   └── worker/
│       └── src/
│
├── packages/
│   ├── core/
│   │   ├── organizations/
│   │   ├── users/
│   │   ├── images/
│   │   ├── recognition/
│   │   ├── profiles/
│   │   ├── datasets/
│   │   └── evaluations/
│   │
│   ├── ai-engine/
│   │   ├── interfaces/
│   │   ├── orchestrator/
│   │   ├── model-registry/
│   │   ├── model-router/
│   │   ├── result-normalizer/
│   │   └── adapters/
│   │       ├── gemini/
│   │       ├── ollama/
│   │       ├── huggingface/
│   │       └── custom/
│   │
│   ├── vision-models/
│   │   ├── qwen/
│   │   ├── florence/
│   │   ├── grounding-dino/
│   │   ├── sam2/
│   │   ├── yolo/
│   │   └── paddleocr/
│   │
│   ├── infrastructure/
│   │   ├── interfaces/
│   │   ├── providers/
│   │   │   ├── local/
│   │   │   ├── aws/
│   │   │   └── google-cloud/
│   │   └── configuration/
│   │
│   ├── database/
│   ├── contracts/
│   ├── validation/
│   ├── image-processing/
│   └── observability/
│
├── infrastructure/
│   ├── docker/
│   ├── docker-compose.yml
│   ├── terraform/
│   │   ├── modules/
│   │   └── environments/
│   │       ├── local/
│   │       ├── staging/
│   │       └── production/
│   └── deployment/
│
├── python-services/
│   ├── vision-worker/
│   ├── model-serving/
│   └── requirements/
│
├── storage/
│   ├── originals/
│   ├── processed/
│   ├── thumbnails/
│   └── temporary/
│
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── e2e/
│   └── evaluation/
│
├── docs/
│   ├── architecture/
│   ├── api/
│   ├── database/
│   ├── ai-models/
│   ├── security/
│   └── deployment/
│
├── scripts/
├── .env.example
├── .gitignore
├── package.json
├── pnpm-workspace.yaml
├── docker-compose.yml
└── README.md
```

This structure is the architectural target. Claude Code may refine the exact package boundaries when necessary, but must preserve the separation between core business logic, AI integrations and infrastructure adapters.

---

# 21. ENVIRONMENT CONFIGURATION

Create separate configuration for local, staging and production.

Local `.env.example`:

```env
APP_ENV=local
APP_NAME=VIE

WEB_PORT=3000
API_PORT=4000

DATABASE_URL=postgresql://vie:vie_local@localhost:5432/vie
REDIS_URL=redis://localhost:6379

STORAGE_PROVIDER=local
LOCAL_STORAGE_PATH=./storage

QUEUE_PROVIDER=bullmq
CACHE_PROVIDER=redis

AI_DEFAULT_PROVIDER=gemini

GEMINI_API_KEY=

OLLAMA_BASE_URL=http://localhost:11434

LOG_LEVEL=debug
```

Use a configuration validation module.

Fail fast when required configuration is missing.

Never commit real API keys or production secrets.

Keep `.env.local` and other sensitive files in `.gitignore`.

For production, use platform-managed credentials and secrets rather than relying on local development environment files.

---

# 22. DEVELOPMENT ROADMAP

Develop in milestones.

Do not try to build the entire platform in one operation.

## M1 — Project foundation

- Inspect local hardware and development tools.
- Create pnpm monorepo.
- Set up Next.js.
- Set up NestJS.
- Set up Docker Compose.
- Configure PostgreSQL.
- Configure Redis.
- Configure Prisma.
- Create shared contracts.
- Set up testing.
- Set up linting and formatting.
- Write initial architecture documentation.

Acceptance criteria:

- Application starts locally.
- Database connection works.
- Redis connection works.
- Migrations run.
- Tests pass.
- Docker services start correctly.

## M2 — Identity and organizations

- User authentication.
- Organization management.
- Memberships.
- Roles and permissions.
- Tenant-aware repositories.
- Audit logs.

Acceptance criteria:

- Multiple organizations can be created.
- Users can belong to organizations.
- Cross-tenant access is blocked.
- Authorization tests pass.

## M3 — Image management

- Upload API.
- Local storage adapter.
- Image validation.
- Image processing.
- Metadata management.
- Image grouping.
- Duplicate detection.
- Image history.

Acceptance criteria:

- Users can upload images.
- Images are stored locally.
- Metadata is saved.
- Invalid files are rejected.
- Storage implementation is interchangeable.

## M4 — AI provider foundation

- Model Provider interface.
- Model Registry.
- Gemini adapter.
- Provider credentials management.
- Model capability definitions.
- Standardized model result.
- Provider health checks.

Acceptance criteria:

- Gemini can analyze an uploaded image.
- Response is normalized.
- Provider errors are handled.
- No Gemini-specific dependency exists in core business logic.

## M5 — Recognition engine

- Recognition profiles.
- Profile versions.
- Prompts.
- Output schemas.
- Model Router.
- AI Orchestrator.
- Background workers.
- Async analysis jobs.
- Result validation.

Acceptance criteria:

- Single-model execution works.
- Parallel execution works.
- Sequential execution works.
- Results are versioned and traceable.

## M6 — Additional AI models

- Ollama adapter.
- Qwen integration where hardware/runtime allows.
- Florence integration.
- Grounding DINO integration.
- SAM 2 integration.
- PaddleOCR integration.
- Custom endpoint adapter.

Acceptance criteria:

- At least two distinct AI provider/runtime integrations work.
- Specialized models can be used for their supported tasks.
- Models can be enabled and disabled independently.
- Unsupported capabilities are rejected gracefully.

## M7 — Human review and evaluation

- Review interface.
- Corrections.
- Annotation management.
- Dataset management.
- Evaluation runs.
- Model comparison.
- Profile comparison.
- Metrics and reports.

Acceptance criteria:

- Human corrections are stored separately.
- Dataset versions are reproducible.
- Evaluation metrics can be compared.
- Profile publishing is controlled.

## M8 — Dashboard and developer platform

- Super Admin dashboard.
- Customer dashboard.
- Model Registry UI.
- Recognition Profile UI.
- AI Comparison Lab.
- API key management.
- API documentation.
- Webhooks.
- Usage analytics.

Acceptance criteria:

- Real backend operations power the UI.
- Permissions are enforced.
- External API integrations work.
- Dashboard is responsive.

## M9 — Cloud migration readiness

- AWS adapter implementations.
- S3 storage adapter.
- SQS queue adapter.
- AWS secrets integration.
- Docker production images.
- Terraform modules.
- Migration documentation.
- Staging deployment tests.

Acceptance criteria:

- Core business logic remains unchanged.
- AWS adapters pass integration tests.
- Storage and queue behavior is tested.
- Local development remains functional.

---

# 23. TESTING REQUIREMENTS

Use automated tests throughout development.

### Unit tests

Test:

- Recognition profiles.
- Model routing.
- Result normalization.
- Schema validation.
- Tenant authorization.
- Cost calculations.
- Queue job creation.
- Provider error handling.

### Integration tests

Test:

- PostgreSQL.
- Redis.
- Storage adapters.
- AI provider adapters using mocks and controlled integration tests.
- Job execution.
- Webhooks.
- Model orchestration.

### End-to-end tests

Test:

1. User registration.
2. Organization creation.
3. Image upload.
4. Recognition profile creation.
5. Model selection.
6. Analysis execution.
7. Result viewing.
8. Human correction.
9. Evaluation execution.

### Architecture tests

Add checks to prevent:

- Core modules importing AWS SDKs.
- Core modules importing Google Cloud SDKs.
- Business modules directly using filesystem APIs.
- Business modules directly accessing cloud queues.
- AI orchestration depending directly on Gemini SDK.

---

# 24. PERFORMANCE AND SCALABILITY TARGETS

Initial design target:

1,000–10,000 images per day.

Use asynchronous processing and horizontal worker scaling.

Initial engineering targets to validate:

| Measurement | Target |
|---|---|
| API job acceptance | P95 below 500 ms |
| Standard analysis | P95 below 60 seconds, depending on model |
| Schema validation | P95 below 200 ms |
| API availability | 99.9% target |
| Job duplication | Idempotent processing |
| Tenant isolation | No cross-tenant access |
| Traceability | Every analysis records model and profile versions |

These are targets, not guaranteed performance.

Actual latency and cost depend on model selection, provider limits, image size and hardware.

---

# 25. CLAUDE CODE DEVELOPMENT RULES

Claude Code must follow these instructions throughout the project.

## Before implementation

1. Read this entire specification.
2. Inspect the existing repository before making changes.
3. Inspect local hardware and installed software.
4. Check whether any existing application or project files should be preserved.
5. Identify missing tools and dependencies.
6. Propose the implementation plan for the current milestone.
7. Explain significant architecture decisions.
8. Do not overwrite existing work without checking.

## During implementation

1. Work milestone by milestone.
2. Implement real functionality, not placeholder-only modules.
3. Use TypeScript strict mode.
4. Use clean architecture and dependency inversion where useful.
5. Keep modules small and focused.
6. Use shared contracts.
7. Validate all external inputs.
8. Handle errors explicitly.
9. Write tests for implemented functionality.
10. Run lint, type checking and tests after changes.
11. Update documentation.
12. Never expose secrets.
13. Never hardcode credentials.
14. Never add cloud SDK dependencies to core business modules.
15. Never create unnecessary microservices.
16. Never download large AI models without checking hardware and obtaining approval.
17. Never silently change an established database schema without migrations.
18. Do not claim a feature works until it has been tested.

## Before completing each milestone

Provide:

- What was implemented.
- Files created or modified.
- Dependencies added.
- Database migrations.
- Tests executed.
- Test results.
- Remaining issues.
- How to run the new functionality.
- Any architectural decisions that changed.

Do not begin the next milestone automatically if the current milestone has unresolved critical failures.

Ask for approval before destructive operations, production deployments, paid resource creation or major architecture changes.

---

# 26. INITIAL TASK FOR CLAUDE CODE

Do not implement the entire platform immediately.

Start with a repository and environment assessment.

Perform these steps:

### Step 1: Inspect the machine

Check:

- macOS version.
- CPU architecture.
- RAM.
- Available disk space.
- Node.js version.
- npm/pnpm availability.
- Python version.
- Docker availability.
- PostgreSQL availability.
- Redis availability.
- Git availability.

### Step 2: Inspect the repository

If the repository already contains code:

- Identify existing architecture.
- Identify existing dependencies.
- Identify existing applications.
- Identify reusable components.
- Identify potential conflicts.
- Preserve valuable existing work.

If it is empty, prepare the monorepo foundation.

### Step 3: Prepare architecture documentation

Create:

- `docs/architecture/ARCHITECTURE.md`
- `docs/architecture/PROVIDER-ABSTRACTION.md`
- `docs/architecture/AI-ORCHESTRATION.md`
- `docs/architecture/DATA-FLOW.md`
- `docs/database/DATABASE-DESIGN.md`
- `docs/security/SECURITY.md`
- `docs/deployment/LOCAL-DEVELOPMENT.md`
- `docs/deployment/AWS-MIGRATION.md`
- `DEVELOPMENT-RULES.md`

### Step 4: Create an implementation plan

Break M1 into small tasks.

For each task, explain:

- Objective.
- Files to create.
- Dependencies.
- Implementation approach.
- Acceptance criteria.
- Tests.

### Step 5: Wait for approval

Do not start implementing the entire platform.

Present the environment assessment, repository assessment, architecture decisions and M1 task plan first.

---

# 27. DEFINITION OF SUCCESS

VIE will be considered architecturally successful when:

1. It runs completely locally without AWS.
2. It supports multiple organizations securely.
3. It can connect to multiple AI providers.
4. It can run different models for different image recognition tasks.
5. It can switch between local and cloud infrastructure adapters.
6. Its recognition engine produces standardized outputs.
7. Customers can create and version recognition profiles.
8. Human feedback can be evaluated against model predictions.
9. Model performance and operating costs can be measured.
10. Future AWS deployment does not require rewriting core business logic.

**Final instruction to Claude Code:**

Build VIE as a modular, extensible and maintainable image intelligence platform. Prioritize architectural correctness, tenant security, provider independence, reliable recognition workflows and testability.

Start locally. Keep the infrastructure cloud-independent. Make AI models interchangeable. Make AWS a future deployment option, not a development dependency.

Begin with the repository and environment assessment described in Section 26. Do not skip the assessment or attempt to implement every feature in one step.