VIE finds renovation objects in photos. It runs on your own computer.


WHAT YOU NEED

- Docker Desktop: https://www.docker.com/products/docker-desktop/
- 8 GB of memory for Docker. 6 GB is the minimum.
  Mac: Docker Desktop, Settings, Resources, Memory.
  Windows: Docker uses half of the memory of the computer, so 16 GB in the computer is enough.
- 12 GB of free disk space.
- Internet for the first start only.


START

1. Open Docker Desktop and wait until it says that the engine is running.
2. Mac or Linux: open Terminal, type "bash" and a space, drag the file start.sh into the window,
   and press Enter.
   Windows: double-click start.cmd. If Windows shows a warning, choose "More info" and "Run anyway".
3. VIE opens in your browser: http://localhost:3001

The first start downloads the AI model (1.3 GB). If it stops, start again and it continues.
After that, VIE starts together with Docker Desktop.


ANOTHER AI (OPTIONAL)

The local AI needs no key, and your photos stay on this computer. To use another one, such as Groq,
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
- Delete everything:         docker compose down --volumes --rmi all
                             This also deletes all photos, results and the AI model.


IF IT DOES NOT WORK

- "port is already allocated" or "address already in use": change VIE_PORT in settings.txt.
- It stops or is very slow: give Docker more memory and close other programs.
- To see what happened: docker compose logs


LICENSES

VIE uses programs of others. See THIRD-PARTY.txt. The local AI model is free only for companies
with a yearly revenue below 10 million US dollars.
