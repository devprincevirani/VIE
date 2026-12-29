# Security

The main risks and when each protection is built. The rules are in [section 15 of the specification](../../VIE-MASTER-SPECIFICATION.md#15-security-and-privacy).

**Status:** the parts of M1, M2, templates and the login are built. The rest is design.

## Who can reach what

| Area | Contains | Reached by |
|---|---|---|
| Public | Web app, Core, short-lived file links | Anyone who can reach VIE. Core answers only people who are logged in. |
| Internal | Image, AI, Vision | Other services with a valid token |
| Data | PostgreSQL, Redis, files | Only the service that owns them |

Vision has no internet access when hosted. The AI service can reach the platforms that people add on the page **AI models**.

In Docker, each service has its own file with only its own passwords and secrets. PostgreSQL, Redis, the local AI, Core and Image have no way to the internet. Only the AI service does, for online AIs, and the web app, because Docker needs it to open a port. The AI service also reaches the computer itself, for Ollama.

## Main risks

| Risk | Protection |
|---|---|
| A company sees another company's data | Organization taken from the session or key, checks in the code, Row-Level Security, and tests on every endpoint |
| A stolen API key | Hashed storage, limited scopes, expiry, quick removal, last-used date |
| A stolen session | HttpOnly cookie, expiry, and logging out everywhere with a new password. See [Login](#login). |
| A guessed password | At least 10 characters, slow hashing, and a limit on wrong tries |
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

## Login

Everyone has their own account, with an email address and a password. The first person who opens VIE makes the account of the admin. After that, only an admin adds people.

- **Passwords** are saved only as a hash, made with Argon2id. It is slow and needs memory on purpose, so someone with a copy of the database can try only a few passwords a second. A new password has at least 10 characters.
- **The cookie** holds a random value. Scripts on a page cannot read it, and another website cannot use it to change something. With a public address, the browser sends it only over https. The database has only the hash of the value, so a copy of the database lets nobody in.
- **A login ends** after 14 days, or when the person logs out. A new password, another role and a block end every login of that person. Core reads the role again for each request.
- **Guessing stops after 10 wrong passwords** for one email address, and after 10 from one internet address. The next try works 15 minutes after the last one, or at once when an admin gives a new password. On your own computer VIE does not know internet addresses, so there all people together have 100 tries. Without Redis nobody can log in, because then nothing would count the tries.
- **Closed by default.** Every address of Core needs a login, unless the code says that it is public. So an address that someone forgets is closed, and not open. Public are the status of VIE, the question who is logged in, the login and the first start.
- **The last admin** cannot be blocked or become a user, so VIE always has one.

| | Admin | User |
|---|---|---|
| Analyze photos, choose the AI for a photo, use templates | Yes | Yes |
| See photos, results and the history | All | Only their own |
| Delete a photo | All | Only their own |
| Make, change, delete and go back to templates | Yes | No |
| Add, change, activate and delete AI models | Yes | No |
| Add people, give a new password, change a role, block | Yes | No |

Core checks this for every request, whatever the web app shows. A photo or result of another person gives `404` with the same words as one that does not exist. `403` would say that it exists. Photos and results from before the login have no owner, so only an admin sees them.

### What the login does not do

- **The link of a photo works without a login.** Core gives it only to people who may see the photo, but whoever has the link can open the photo until it ends. That takes between 60 and 70 minutes. The link for an upload works for 10 minutes.
- **The description of the API** at `/api/docs` opens without a login on your own computer. It has no photos, results or names in it. A VIE with a public address does not have this page.
- **No keys for other software.** Until API keys are built, other software logs in like a person, with `POST /api/v1/auth/login`, and gets a cookie for 14 days. Give it its own account with the role User.
- **Someone can lock out another person for 15 minutes,** with 10 wrong passwords for their email address. People who are logged in already do not notice it.
- **No second step,** such as a code on a phone. A stolen password is enough. This comes in M7.
- **No list of who did what.** VIE saves who added a photo and who started an analysis, but not who changed a template, an AI or a person. The audit log is not built yet.
- **An admin knows the first password** that they give to a person, until that person changes it. VIE does not ask for a change.
- **Browsers share cookies between all ports of `localhost`.** Another program on this computer that shows a page at `localhost` receives the cookie of VIE too. So open only programs that you trust there.
- **The first start is open on your own computer.** Until someone makes the account of the admin, everyone who can open VIE there can do it. Make it right after the installation. A VIE with a public address asks for `CORE_SETUP_PASSWORD` first.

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

## Before M7

The login does not make VIE ready for customers. Until it is hosted:

- All services accept connections only from the computer they run on. In Docker, only the web app does.
- Core refuses a request that another website sends through the browser, and a request under another name than `localhost`. This protects the login and the first start too, which work without a cookie.
- There is one organization, and it must not hold customer photos.
- Everyone who is logged in uses the same AIs and templates. Only photos and results are separate.

### The test version on Render

[This version](../deployment/RENDER.md) can be opened through the internet, so more applies to it:

- Everyone can open the login page and try passwords there. The limits above stop them after 10 wrong ones.
- A stranger cannot make the first account. It needs `VIE_PASSWORD`, which Core gets as `CORE_SETUP_PASSWORD`. Core does not start with a public address and without a password of at least 16 characters. After the first start it opens nothing.
- Without a login, only three things work: the status of VIE, the login itself, and the signed links of photos. Those end after about an hour and cannot be guessed.
- Search engines are asked not to show VIE.
- Core also answers under the name of that site (`CORE_PUBLIC_HOST`), and under no other one. Other websites are still refused.
- Only the web app can be reached from outside. The services, PostgreSQL and Redis cannot.
- It is still only for test photos, because the free plan has no backups and online AIs get the photos.

## When each protection is built

| Milestone | Protections |
|---|---|
| M1 | Checked settings, separate database users, no secrets in logs or git |
| M2 | File checks, location removal, short-lived links, internal tokens, Row-Level Security, customer photo setting, encrypted provider keys, address check for AI platforms |
| After M2 | Limits for templates, and results built only from their fields |
| M4, built | Passwords, sessions, the roles admin and user, own photos, a limit on wrong tries |
| M4, not built | API keys, audit log, several organizations and tests that keep them apart |
| M5 | Request limits, cost limits, webhook signing and address checks |
| M7 | Two-step sign-in, a key pair for each service, secret store (also for `AI_KEYS_SECRET`), backups, photo and organization deletion, alerts, security review |
| M8 | Model file checks, Vision without internet access |
| M9 | Protection against fake sign-ups and abuse |

## If something goes wrong

Before M7, write short instructions for a leaked key, a data leak and a lost database. They must say who acts, how to stop the problem, how to check what was affected and when to tell customers.
