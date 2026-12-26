# Local development

**Status:** works since M1.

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
| Ollama | Not installed | Optional in M3 |

### Other data on this Mac

PostgreSQL on port 5432 holds `renovation` and `renovation_test`. Redis on port 6379 holds 311 keys. They belong to other work, and VIE never connects to them. VIE has its own PostgreSQL on 5433 and Redis on 6380, both in Docker.

The Renovation Intelligence containers start with Docker Desktop and use port 3000, so VIE's web app uses 3001.

### AI models on this Mac

- Gemini and Groq run on their own servers, so this Mac's speed does not matter.
- Ollama can run small models for testing, but probably slowly.
- PyTorch no longer publishes new versions for Intel Macs, so the Vision service runs in a Linux container.

## How it runs

PostgreSQL and Redis run in Docker. The web app and services run directly on the Mac, which is faster and uses less memory. About 4 GB of memory for Docker is enough.

Running everything inside Docker comes in M7, when VIE is prepared for hosting.

## Ports

| Port | Used by | Starts in |
|---|---|---|
| 3001 | Web app | M1 |
| 4000 | Core | M1 |
| 4001 | Image | M2 |
| 4002 | AI | M2 |
| 5433 | PostgreSQL | M1 |
| 6380 | Redis | M1 |
| 8000 | Vision | M8 |

## Commands

| Command | Does |
|---|---|
| `pnpm install` | Installs libraries |
| `pnpm env:init` | Creates `.env.local`, and never replaces an existing one |
| `pnpm dev` | Starts everything: databases, migrations, Core and the web app |
| `pnpm check` | Runs every check except the browser tests |
| `pnpm test:e2e` | Tests the real app in a browser. It stops and starts VIE's databases. |
| `pnpm format` | Fixes code formatting |
| `pnpm infra:up` | Starts only PostgreSQL and Redis |
| `pnpm infra:down` | Stops PostgreSQL and Redis, and keeps their data |
| `pnpm db:migrate` | Updates the databases |

The first time you run the browser tests, run `pnpm exec playwright install chromium`.

## If something does not work

| Problem | Try |
|---|---|
| "Cannot connect to the Docker daemon" | Open Docker Desktop and wait until it says it is running |
| "Port is already allocated" or "address already in use" | Another program uses that port. `lsof -nP -iTCP:3001 -sTCP:LISTEN` shows which one. |
| A setting is missing | Compare `.env.local` with `.env.example` |
| The status page says a database has stopped | Run `pnpm infra:up` |
| You want an empty database | `docker compose down --volumes` **deletes all of VIE's local data**. Then run `pnpm dev`. |

## Keys

Put AI keys in `.env.local`, which git ignores. Never put them in chat, screenshots or `.env.example`.
