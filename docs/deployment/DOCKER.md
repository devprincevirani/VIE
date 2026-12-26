# Run VIE in Docker

This runs all of VIE on one computer. You need only [Docker Desktop](https://www.docker.com/products/docker-desktop/) and a copy of this repository. To change the code, use [LOCAL-DEVELOPMENT.md](LOCAL-DEVELOPMENT.md) instead.

Give Docker at least 7 GB of memory (Docker Desktop: Settings, Resources) and keep 10 GB of disk space free.

## Start

```bash
docker compose -f docker-compose.app.yml up --build --detach --wait
```

Then open <http://localhost:3001>.

The first start takes several minutes. It builds the images, creates random passwords, prepares the databases and downloads the local AI model (1.3 GB). If the download stops, run the same command again and it continues.

Port 3001 must be free, so stop `pnpm dev` first.

## Online AI (optional)

The local AI works without a key. To use Gemini as well, make a file named `.env` next to `docker-compose.app.yml`:

```bash
GEMINI_API_KEY=your-key
```

Run the start command again. Git ignores this file, and it never becomes part of an image. With the online AI, photos are sent to Google. With the local AI, they stay on this computer.

## Stop, update and delete

| What | Command |
|---|---|
| Stop, keep all data | `docker compose -f docker-compose.app.yml down` |
| Update | `git pull`, then the start command |
| See messages from the services | `docker compose -f docker-compose.app.yml logs --follow` |
| Delete everything, also photos and results | `docker compose -f docker-compose.app.yml down --volumes` |

The last command also deletes the model, so the next start downloads it again.

## How it is set up

- Only the web app can be opened, and only from this computer.
- The local AI has no internet connection. Only the AI service can reach it.
- Passwords and secrets are made on the first start and saved in the Docker volumes `vie-app_admin` and `vie-app_settings`. They are not in the repository or in an image.
- `secrets`, `databases` and `local-ai-model` run at each start and then stop. "Exited (0)" is normal for them.
- The photos are in the volume `vie-app_photos`, and the results in `vie-app_postgres-data`.
