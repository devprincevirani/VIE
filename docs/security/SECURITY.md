# Security

The main risks and when each protection is built. The rules are in [section 15 of the specification](../../VIE-MASTER-SPECIFICATION.md#15-security-and-privacy).

**Status:** the parts of M1, M2 and templates are built. The rest is design.

## Who can reach what

| Area | Contains | Reached by |
|---|---|---|
| Public | Web app, Core, short-lived file links | Anyone |
| Internal | Image, AI, Vision | Other services with a valid token |
| Data | PostgreSQL, Redis, files | Only the service that owns them |

Vision has no internet access when hosted. The AI service can reach the platforms that people add on the page **AI models**.

In Docker, each service has its own file with only its own passwords and secrets. PostgreSQL, Redis, the local AI, Core and Image have no way to the internet. Only the AI service does, for online AIs, and the web app, because Docker needs it to open a port. The AI service also reaches the computer itself, for Ollama.

## Main risks

| Risk | Protection |
|---|---|
| A company sees another company's data | Organization taken from the session or key, checks in the code, Row-Level Security, and tests on every endpoint |
| A stolen API key | Hashed storage, limited scopes, expiry, quick removal, last-used date |
| A stolen session | HttpOnly cookie, expiry, and sign-out on all devices |
| A harmful file | Real content check, limits on size, pixels and the longest side, one photo at a time, processing in a separate service with limited memory |
| Private details in photos | Location removed from copies, private files, deletion after a set time |
| Photos sent to an unsuitable provider | "Customer photos allowed" is off by default and checked before each call |
| Instructions hidden in a photo | Models have no tools or secrets, and output is treated as data |
| Harmful instructions in a template | The same, and the result has only the fields of the template. See [Templates](#templates). |
| A webhook address that reaches private systems | HTTPS only, address checked after DNS lookup and at connection time, no redirects |
| A harmful model file | Fixed version, safe file format, no remote code, administrators only |
| A leaked provider key | Encrypted in the database, opened only by the AI service, never shown again, and spending limits are set with the provider |
| An AI address that reaches private systems | For "Other", HTTPS only and never an address inside VIE's own network. The address of a saved AI cannot change, so its key never goes elsewhere. A public name can still point to a private address, but VIE's own parts do not speak HTTPS, so they cannot answer. |
| Very high AI cost | Limits for each profile and plan, and alerts |

## Keys of AI platforms

- A key is saved in `model_deployments.encrypted_key`, encrypted with AES-256-GCM. This also shows when someone has changed the saved value.
- The secret that opens it, `AI_KEYS_SECRET`, is not in the database. Only the AI service gets it.
- A key is never in an answer, log, error, link or message. Deleting an AI erases its key.
- A copy of the database alone does not reveal a key. A copy together with the settings does, so keep both in different places or protect them like the keys. Without the secret, nobody can open the keys, and each one must be added again.
- Someone who controls the AI service while it runs can use the keys. That was also true when they were in a file.

## Templates

A person writes the instructions of a template and the names of its fields. To VIE they are data, like a photo.

- VIE saves them and sends them to the AI. It never runs them, and they are not in logs.
- VIE adds the format after the person's words, and nobody can change that part. The result is built from the fields of the template. So instructions such as "ignore the format" can make an answer wrong or unusable, but cannot give it another form.
- With an online AI, that company receives the instructions too. Do not write passwords or private details in them.
- Deleting a template only hides it. Its instructions stay in the database, because old results point to them.

Core checks these limits itself, whatever the web app sends:

| What | At most |
|---|---|
| Instructions | 4,000 characters |
| Fields in one answer | 60 |
| Levels inside each other | 6 |
| Choices for one field | 50 |
| Templates of one organization | 200 |

An answer also has limits: 200 items in a list, and 2,000 characters in a text.

## Before M4

There is no sign-in until M4. Until then:

- All services accept connections only from the computer they run on. In Docker, only the web app does.
- Core refuses a request that another website sends through the browser, and a request under another name than `localhost`. Otherwise any website that a person opens could read their photos.
- There is one test organization, and it must not hold customer photos.
- Everyone who can open this VIE can add, change and choose the AI. That is only a person at this computer. From M4, only VIE administrators can.
- Everyone who can open this VIE can also add, change and delete templates, except the built-in Renovation. From M4, the roles of an organization decide.

### The test version on Render

[This version](../deployment/RENDER.md) can be opened through the internet, so more applies to it:

- The web app asks for one password before every page and every request. VIE does not start without a password of at least 16 characters.
- Only the signed links of photos work without the password. They end after a while and cannot be guessed.
- Core also answers under the name of that site (`CORE_PUBLIC_HOST`), and under no other one. Other websites are still refused.
- Only the web app can be reached from outside. The services, PostgreSQL and Redis cannot.
- Everyone with the password can do everything. So it is only for test photos.

## When each protection is built

| Milestone | Protections |
|---|---|
| M1 | Checked settings, separate database users, no secrets in logs or git |
| M2 | File checks, location removal, short-lived links, internal tokens, Row-Level Security, customer photo setting, encrypted provider keys, address check for AI platforms |
| After M2 | Limits for templates, and results built only from their fields |
| M4 | Passwords, sessions, roles, API keys, audit log, company separation tests |
| M5 | Request limits, cost limits, webhook signing and address checks |
| M7 | Two-step sign-in, a key pair for each service, secret store (also for `AI_KEYS_SECRET`), backups, photo and organization deletion, alerts, security review |
| M8 | Model file checks, Vision without internet access |
| M9 | Protection against fake sign-ups and abuse |

## If something goes wrong

Before M7, write short instructions for a leaked key, a data leak and a lost database. They must say who acts, how to stop the problem, how to check what was affected and when to tell customers.
