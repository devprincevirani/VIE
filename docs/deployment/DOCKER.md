# Run VIE in Docker

This runs all of VIE on one computer. You need only [Docker Desktop](https://www.docker.com/products/docker-desktop/) and a copy of this repository. To change the code, use [LOCAL-DEVELOPMENT.md](LOCAL-DEVELOPMENT.md) instead.

Give Docker at least 7 GB of memory (Docker Desktop: Settings, Resources) and keep 12 GB of disk space free.

## Start

```bash
docker compose -f docker-compose.app.yml up --build --detach --wait
```

Then open <http://localhost:3001>.

The first start takes several minutes. It builds the images, creates random passwords, prepares the databases and downloads the local AI models (3.1 GB). If the download stops, run the same command again and it continues.

VIE first asks you to make the account of the admin. Then add other people on the page **Users**. More is in the [README](../../README.md#the-first-start-and-the-login).

Later, leave out `--build` to start faster and without internet. VIE also starts by itself together with Docker Desktop, until you stop it.

Port 3001 must be free, so stop `pnpm dev` first. To use another port, put `VIE_PORT=3002` before the command or in a file named `.env` next to `docker-compose.app.yml`.

## The local AIs

VIE comes with two: **Local AI – Fast** and **Local AI – Careful**, which is a little slower and makes fewer mistakes about damage. Choose one on the page **Analyze**. Only one is in memory, so the first photo after a change takes about 10 to 15 seconds longer.

A new installation starts with Careful. An existing one keeps the AI that is active, and its local AI is now called Fast. The first update to this version downloads one more file (1.8 GB).

## Another AI (optional)

The local AIs work without a key. To use another one, open <http://localhost:3001/ai-models>:

1. Press **Add AI** and choose the platform: Groq, Google Gemini, OpenAI, Ollama on this computer, or another one with the OpenAI format.
2. Paste the key and choose a model that can read photos. VIE checks the key at once.
3. Press **Use this**. Every new photo now goes to that AI, without a restart. Exactly one AI is active.

With an AI of a company, photos are sent to that company. With a local AI, they stay on this computer.

`GEMINI_API_KEY` in `.env` is not used anymore. Add the key on the page, then delete it in the file.

**Ollama** runs outside Docker, and VIE looks for it on port 11434. On Mac and Windows this works at once. On Linux, Ollama must also accept connections from Docker, which its setting `OLLAMA_HOST` allows. Do not open it to your whole network. Use a model that runs on this computer: Ollama's cloud models send the photo to Ollama.

## Stop, update and delete

| What | Command |
|---|---|
| Stop, keep all data | `docker compose -f docker-compose.app.yml down` |
| Update | `git pull`, then the start command |
| See messages from the services | `docker compose -f docker-compose.app.yml logs --follow` |
| Delete all photos, results and passwords, keep the AI models | `docker compose -f docker-compose.app.yml down`, then `docker volume rm vie-app_admin vie-app_settings vie-app_postgres-data vie-app_redis-data vie-app_photos` |
| Delete everything, also the AI models | `docker compose -f docker-compose.app.yml down --volumes` |

`pnpm dev` uses the same models, in the volume `vie-models`. After the last command, both download them again.

## If the only admin forgets the password

```bash
docker compose -f docker-compose.app.yml exec core node --env-file=/settings/service.env services/core/dist/modules/accounts/reset-password-command.js
```

VIE must run. The command asks for the email address and a new password, and does not show the password. In the version for another person, leave out `-f docker-compose.app.yml` and run it in the folder of that version.

## Backup

Stop VIE, then copy these volumes together: `vie-app_admin`, `vie-app_settings`, `vie-app_postgres-data`, `vie-app_redis-data` and `vie-app_photos`.

- The keys of AI platforms are encrypted in the database, and the secret that opens them is in `vie-app_settings`. A copy of the database alone cannot open them. If that volume is lost, add each key again.
- Someone with both volumes can open the keys, so keep a full backup as safe as the keys themselves.

## Give VIE to another person

```bash
pnpm docker:share                         # for a computer like this one
pnpm docker:share --platform linux/arm64  # for newer Macs (M1 and later)
```

This makes one file, `share/vie-amd64.tar.gz` or `share/vie-arm64.tar.gz`. The other person needs only Docker Desktop: they unpack the file and run `start.sh` (Mac, Linux) or `start.cmd` (Windows). `README.txt` inside explains it. Building for the other kind of computer is slow, because Docker imitates that computer.

- All images are in the file. Only the AI models are downloaded, at the first start.
- No key, password, account or photo of yours is in it. Each computer makes its own passwords, and the other person makes their own admin account.
- Do not share the `vie-app` images themselves. Docker adds a description with the address of the repository to them.
- The licenses of the programs of others are in the file. The local AI models may be used commercially only by companies with a yearly revenue below 10 million US dollars.
- The shared version has its own data (project `vie-shared`), so you can try it next to `vie-app` with another `VIE_PORT`.

## How it is set up

- Only the web app can be opened, and only from this computer.
- One llama.cpp server runs both local AIs. It has no internet connection, and only the AI service can reach it. PostgreSQL, Redis, Core and Image have no internet either: only the AI service (for online AIs), the web app and the model download do. The AI service also reaches this computer, for Ollama.
- Passwords and secrets are made on the first start and saved in the Docker volumes `vie-app_admin` and `vie-app_settings`. They are not in the repository or in an image. Each service can read only its own. An update adds a new secret when it is missing, and never changes one that is there.
- `secrets`, `databases` and `local-ai-model` run at each start and then stop. "Exited (0)" is normal for them.
- In each database, the running service has another user and password than the setup, which may change tables.
- The photos are in the volume `vie-app_photos`, and the results in `vie-app_postgres-data`.
