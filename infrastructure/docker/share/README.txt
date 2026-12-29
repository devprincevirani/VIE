VIE finds renovation objects in photos. It runs on your own computer.


WHAT YOU NEED

- Docker Desktop: https://www.docker.com/products/docker-desktop/
- 8 GB of memory for Docker. 6 GB is the minimum.
  Mac: Docker Desktop, Settings, Resources, Memory.
  Windows: Docker uses half of the memory of the computer, so 16 GB in the computer is enough.
- 14 GB of free disk space.
- Internet for the first start only.


START

1. Open Docker Desktop and wait until it says that the engine is running.
2. Mac or Linux: open Terminal, type "bash" and a space, drag the file start.sh into the window,
   and press Enter.
   Windows: double-click start.cmd. If Windows shows a warning, choose "More info" and "Run anyway".
3. VIE opens in your browser: http://localhost:3001
4. Make your account: a name, an email address and a password. VIE sends no email. This account is
   the admin. It can add other people on the page "Users".

The first start downloads the AI models (3.1 GB). If it stops, start again and it continues.
After that, VIE starts together with Docker Desktop.


FAST OR CAREFUL

VIE comes with two local AIs. Careful is a little slower and makes fewer mistakes about damage.
Choose one on the page Analyze. The first photo after a change takes about 10 to 15 seconds longer.
A new installation starts with Careful.


ANOTHER AI (OPTIONAL)

The local AIs need no key, and your photos stay on this computer. To use another one, such as Groq,
Google Gemini or OpenAI, open the page "AI models" in VIE:

1. Press "Add AI", choose the platform, paste your own key and choose a model that can read photos.
2. Press "Use this". Every new photo now goes to that AI, so also to that company.

VIE saves the key encrypted on this computer and never shows it again.
A key in an older settings.txt is not used anymore. Add it on the page and delete it in the file.


STOP, UPDATE AND DELETE

Open a terminal in this folder for these commands.

- Stop, keep everything:     docker compose down
- Update:                    unpack the new file, copy your settings.txt into the new folder,
                             and start from there. Your photos and results stay.
                             If you had only one local AI, it is now called Fast, and the
                             first start downloads 1.8 GB for Careful.
- Delete everything:         docker compose down --volumes --rmi all
                             This also deletes all photos, results and the AI models.


IF IT DOES NOT WORK

- "port is already allocated" or "address already in use": change VIE_PORT in settings.txt.
- It stops or is very slow: give Docker more memory and close other programs.
- To see what happened: docker compose logs
- You forgot your password: ask an admin for a new one. If you are the only admin, open a terminal in
  this folder and run:
  docker compose exec core node --env-file=/settings/service.env services/core/dist/modules/accounts/reset-password-command.js


LICENSES

VIE uses programs of others. See THIRD-PARTY.txt. The local AI models are free only for companies
with a yearly revenue below 10 million US dollars.
