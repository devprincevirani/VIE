# VIE on Render, for free

A test version of VIE on the internet, to show it to people. It is not the hosting for customers, which comes in M7.

## What runs where

| Part | On Render | Limits of the free plan |
|---|---|---|
| Web app, Core, Image, AI and their workers | One web service, `noxvie` | 512 MB of memory, a tenth of a processor core. Sleeps after 15 minutes without visitors |
| Redis | Key Value, `vie-queues` | 25 MB, and empty after a restart. VIE then finds waiting work in the database again |
| PostgreSQL, also for the photos | Postgres, `vie-database` | 1 GB, no backups, **expires after 30 days** |

There is no local AI. Photos go to the online AIs that you add, such as Gemini or Groq.

[render.yaml](../../render.yaml) describes all three, and [start.mjs](../../infrastructure/render/start.mjs) starts VIE. The services stay separate in the code. They only run in one program here, because the free plan has no workers and no private services.

## Rules

- **Only test photos.** No customers, no people, no addresses, no documents. Free AI plans may use what they get.
- **One password for everyone.** Who has it can see all photos and results, and use your AI limits. Give it only to people you trust.

## Go live

You need a GitHub account that can open this project, and a free account on [render.com](https://render.com).

1. On render.com, click **New**, then **Blueprint**.
2. Click **Connect** next to the project `VIE`. Render may first ask GitHub for access. Give it only this project.
3. Type a name, such as `vie`, and choose the branch `main`.
4. Look at the list: one web service, one Key Value and one database, all on the plan **Free**. Then click **Deploy Blueprint**.
5. Wait until the service `noxvie` says **Live**. The first time takes about 10 to 15 minutes.
6. Open the service `noxvie`, then **Environment**. Copy the value of `VIE_PASSWORD`.
7. Open the address at the top of the service, such as `noxvie.onrender.com`. Type any user name and the password.
8. In VIE, open **AI models**, click **Add AI** and add Gemini or Groq with your key.

Then add a test photo. **Status** in VIE must say that everything is working.

## Later

| You want to | Do this |
|---|---|
| Put a new version live | Open the service `noxvie`, then **Manual Deploy** and **Deploy latest commit**. A change on GitHub never goes live by itself |
| Change the password | Change `VIE_PASSWORD` under **Environment**. It needs 16 characters or more |
| Change the address | Render never changes the address of a service that exists. Change its `name` in `render.yaml`, and Render makes a new service beside the old one. Add your AI keys again, then delete the old service |
| Keep VIE awake and faster | Change the plan of the service. On December 28, 2026, the smallest paid one cost $7 a month |
| Keep the data after 30 days | Change the plan of the database. On December 28, 2026, the smallest paid one cost $6 a month |

Never change `VIE_SECRET`. The saved AI keys cannot be opened without it.

## After 30 days

Render sends an email before the free database expires. After that you have 14 days to change its plan. Then Render deletes it, with all photos, results, templates and AI keys.

To begin again with an empty one, delete `vie-database`, open the Blueprint and click **Manual sync**. Then deploy the service `noxvie` again. VIE makes all tables by itself.

## If something is wrong

| What you see | What to do |
|---|---|
| A page of Render that says VIE is starting | Wait up to 2 minutes. VIE was asleep |
| The password window comes back | Copy the password again from **Environment**, without spaces |
| VIE does not start | Open the service `noxvie`, then **Logs**, and look for the last error |
| All free services are stopped | The 750 hours or 5 GB of this month are used up. They start again next month |

## Try it on your own computer

```bash
docker build --file infrastructure/render/Dockerfile --tag vie-render .
```

It needs `VIE_DATABASE_URL`, `REDIS_URL`, `VIE_SECRET`, `VIE_PASSWORD` and `RENDER_EXTERNAL_HOSTNAME`. Use `--memory 512m --cpus 0.1` to give it as little as Render does.
