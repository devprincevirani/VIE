#!/bin/sh
# Starts VIE. Run it again after an update, or after a change in settings.txt.
set -eu
cd "$(dirname "$0")"

stop() {
  printf '\n%s\n' "$1" >&2
  exit 1
}
compose() { docker compose --env-file settings.txt "$@"; }

docker info >/dev/null 2>&1 ||
  stop "Docker is not running. Open Docker Desktop, wait until it is ready, and start again."
[ "$(docker version --format '{{.Server.Arch}}')" = "@ARCH@" ] ||
  stop "This file is for another kind of computer (@ARCH@). Ask for the file for $(docker version --format '{{.Server.Arch}}')."
# Docker reports a little less than what you give it.
[ "$(docker info --format '{{.MemTotal}}')" -ge 5500000000 ] ||
  stop "Docker needs at least 6 GB of memory. README.txt explains how to change it."

if [ -z "$(docker image ls --quiet --filter label=vie.version=@VERSION@)" ]; then
  echo "Loading VIE. This takes about a minute."
  docker load --quiet --input images.tar ||
    stop "The images could not be loaded. Check that the disk is not full, and unpack the file again."
fi
echo "Checking the AI models. The first time, this downloads 3.1 GB."
compose run --rm local-ai-model || stop "The AI models are not complete. Start again and it continues."
echo "Starting VIE. This takes about a minute."
compose up --detach --wait --remove-orphans ||
  stop "VIE did not start. README.txt explains what to do (IF IT DOES NOT WORK)."
# Removes the images of an older version.
docker image prune --force --filter label=vie.version >/dev/null

address="http://$(compose port web 3001 | sed 's/127.0.0.1/localhost/')"
printf '\nVIE is ready: %s\n' "$address"
open "$address" 2>/dev/null || xdg-open "$address" 2>/dev/null || true
