# Local development

**Status:** works since M1. To use VIE without changing its code, see [Run VIE in Docker](DOCKER.md).

## This Mac

Checked on 26 December 2026.

| Item | Found | Suitable |
|---|---|---|
| macOS | 15.7.5 | Yes |
| Processor | Intel Core i5-10400, 6 cores | Yes |
| Memory | 16 GB | Yes, but limited for AI models |
| Free disk | 310 GB | Yes |
| Graphics | Intel UHD, 1.5 GB shared | Not useful for AI models |
| Node.js | 26.13.1 LTS | Yes |
| pnpm | 12.21.0 | Yes |
| Docker | 29.9.3, Compose 5.7.0 | Installed. Docker Desktop was not running. |
| Python | 3.14.10 | Not needed until M8, and Vision has its own version in Docker |
| Git and GitHub CLI | 2.50.1 and 2.104.0 | Yes |
| Local AI models | LFM3-VL 2B in Docker, in two sizes: Fast and Careful. Only one is in memory, about 2.4 GB. | Yes, 40 to 55 seconds for each photo with Fast, a little longer with Careful |

### Other data on this Mac

PostgreSQL on port 5432 holds `renovation` and `renovation_test`. Redis on port 6379 holds 311 keys. They belong to other work, and VIE never connects to them. VIE has its own PostgreSQL on 5433 and Redis on 6380, both in Docker.

The Renovation Intelligence containers start with Docker Desktop and use port 3000, so VIE's web app uses 3001.

### AI models on this Mac

- LFM3-VL 2B runs in Docker with llama.cpp, on the processor. It looks at one photo at a time. The settings of both sizes are in `infrastructure/docker/local-ai/models.ini`.
- Another llama.cpp server can take its place. Set `LOCAL_AI_URL`. The server must offer both models, with the names `LFM3-VL-2B-Q4` and `LFM3-VL-2B-Q8`. Without `LOCAL_AI_URL`, VIE has no local AI.
- Other AIs are added on the page **AI models**. For Ollama on this Mac, VIE uses `OLLAMA_URL`, which is `http://127.0.0.1:11434`.
- Groq, Gemini and OpenAI run on their own servers, so this Mac's speed does not matter.
- PyTorch no longer publishes new versions for Intel Macs, so the Vision service runs in a Linux container.

## How it runs

PostgreSQL, Redis and the local AIs run in Docker. The web app and services run directly on the Mac, so a change in the code shows at once. Each service has two processes: one answers requests, and a worker does the slow work.

## Ports

| Port | Used by | Starts in |
|---|---|---|
| 3001 | Web app | M1 |
| 4000 | Core | M1 |
| 4001 | Image | M2 |
| 4002 | AI | M2 |
| 5433 | PostgreSQL | M1 |
| 6380 | Redis | M1 |
| 8081 | Local AIs | M2 |
| 8000 | Vision | M8 |

## Commands

| Command | Does |
|---|---|
| `pnpm install` | Installs libraries |
| `pnpm env:init` | Creates `.env.local`, or adds settings that are missing in it. Never changes a setting that is there. |
| `pnpm dev` | Starts everything: databases, the local AIs, migrations, all services and the web app |
| `pnpm check` | Runs every check except the browser tests |
| `pnpm test:e2e` | Tests the real app in a browser. It stops and starts VIE's databases. |
| `pnpm format` | Fixes code formatting |
| `pnpm infra:up` | Starts only PostgreSQL, Redis and the local AIs |
| `pnpm infra:down` | Stops them, and keeps their data |
| `pnpm db:migrate` | Updates the databases |
| `pnpm --filter @vie/core reset-password` | Gives a person a new password, when no admin can do it on the page **Users** |

The first time you run the browser tests, run `pnpm exec playwright install chromium`.

## If something does not work

| Problem | Try |
|---|---|
| "Cannot connect to the Docker daemon" | Open Docker Desktop and wait until it says it is running |
| "Port is already allocated" or "address already in use" | Another program uses that port. `lsof -nP -iTCP:3001 -sTCP:LISTEN` shows which one. |
| A setting is missing, for example after an update | Run `pnpm env:init` |
| The status page says a database has stopped | Run `pnpm infra:up` |
| You want an empty database | `docker compose down --volumes` **deletes all of VIE's local data**, and the AI models, which are downloaded again. Then run `pnpm dev`. |

## Keys

Add the keys of AI platforms at <http://localhost:3001/ai-models>, not in a file. How it works is in the [README](../../README.md#choose-the-ai). `GEMINI_API_KEY` in `.env.local` is not used anymore, so you can delete that line. Never put keys in chat, screenshots or `.env.example`.

VIE encrypts them with `AI_KEYS_SECRET`. `pnpm env:init` creates it in `.env.local`, which git ignores. Do not change or lose it: the saved keys could not be opened, and you would have to add each one again.
