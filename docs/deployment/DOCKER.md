# Run VIE in Docker

This runs all of VIE on one computer. You need only [Docker Desktop](https://www.docker.com/products/docker-desktop/) and a copy of this repository. To change the code, use [LOCAL-DEVELOPMENT.md](LOCAL-DEVELOPMENT.md) instead.

Give Docker at least 7 GB of memory (Docker Desktop: Settings, Resources) and keep 10 GB of disk space free.

## Start

```bash
docker compose -f docker-compose.app.yml up --build --detach --wait
```

Then open <http://localhost:3001>.

The first start takes several minutes. It builds the images, creates random passwords, prepares the databases and downloads the local AI model (1.3 GB). If the download stops, run the same command again and it continues.

Later, leave out `--build` to start faster and without internet. VIE also starts by itself together with Docker Desktop, until you stop it.

Port 3001 must be free, so stop `pnpm dev` first. To use another port, put `VIE_PORT=3002` before the command or in the file `.env` below.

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
| Delete all photos, results and passwords, keep the model | `docker compose -f docker-compose.app.yml down`, then `docker volume rm vie-app_admin vie-app_settings vie-app_postgres-data vie-app_redis-data vie-app_photos` |
| Delete everything, also the model | `docker compose -f docker-compose.app.yml down --volumes` |

`pnpm dev` uses the same model, in the volume `vie-models`. After the last command, both download it again.

## Give VIE to another person

```bash
pnpm docker:share                         # for a computer like this one
pnpm docker:share --platform linux/arm64  # for newer Macs (M1 and later)
```

This makes one file, `share/vie-amd64.tar.gz` or `share/vie-arm64.tar.gz`. The other person needs only Docker Desktop: they unpack the file and run `start.sh` (Mac, Linux) or `start.cmd` (Windows). `README.txt` inside explains it. Building for the other kind of computer is slow, because Docker imitates that computer.

- All images are in the file. Only the model is downloaded, at the first start.
- No key, password or photo of yours is in it. Each computer makes its own passwords.
- Do not share the `vie-app` images themselves. Docker adds a description with the address of the repository to them.
- The licenses of the programs of others are in the file. The local AI model may be used commercially only by companies with a yearly revenue below 10 million US dollars.
- The shared version has its own data (project `vie-shared`), so you can try it next to `vie-app` with another `VIE_PORT`.

## How it is set up

- Only the web app can be opened, and only from this computer.
- The local AI has no internet connection. Only the AI service can reach it. PostgreSQL, Redis, Core and Image have no internet either: only the AI service (for Gemini), the web app and the model download do.
- Passwords and secrets are made on the first start and saved in the Docker volumes `vie-app_admin` and `vie-app_settings`. They are not in the repository or in an image. Each service can read only its own.
- `secrets`, `databases` and `local-ai-model` run at each start and then stop. "Exited (0)" is normal for them.
- In each database, the running service has another user and password than the setup, which may change tables.
- The photos are in the volume `vie-app_photos`, and the results in `vie-app_postgres-data`.
