# Local development

**Status:** the Mac has been checked. The commands below arrive in M1.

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

### AI models on this Mac

- Gemini and Groq run on their own servers, so this Mac's speed does not matter.
- Ollama can run small models for testing, but probably slowly.
- PyTorch no longer publishes new versions for Intel Macs, so the Vision service runs in a Linux container.

## Two ways to run

| Mode | In Docker | Directly on the Mac | Use for |
|---|---|---|---|
| Normal | PostgreSQL, Redis | Web app and services | Daily work |
| Full | Everything | Nothing | Checking the Docker images |

About 4 GB of memory for Docker is enough in normal mode.

## Ports

| Port | Used by | Starts in |
|---|---|---|
| 3000 | Web app | M1 |
| 4000 | Core | M1 |
| 4001 | Image | M2 |
| 4002 | AI | M2 |
| 5433 | PostgreSQL | M1 |
| 6380 | Redis | M1 |
| 8000 | Vision | M8 |

## Commands planned for M1

| Command | Does |
|---|---|
| `pnpm install` | Installs libraries |
| `pnpm env:init` | Creates `.env.local`, and never replaces an existing one |
| `pnpm infra:up` | Starts PostgreSQL and Redis |
| `pnpm db:migrate` | Updates the databases |
| `pnpm dev` | Starts the web app and services |
| `pnpm check` | Runs style, type, boundary and automatic tests |
| `pnpm infra:down` | Stops PostgreSQL and Redis, and keeps their data |

## Keys

Put AI keys in `.env.local`, which git ignores. Never put them in chat, screenshots or `.env.example`.
