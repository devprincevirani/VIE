#!/usr/bin/env bash
# Creates random passwords and secrets on the first start. Later starts keep them, because the
# databases were made with these passwords.
#   /admin:    for PostgreSQL and the database setup only.
#   /settings: for Core, Image and AI.
set -euo pipefail
umask 077

if [ -f /settings/services.env ]; then
  echo "The passwords already exist."
  exit 0
fi

random() { node -p 'require("node:crypto").randomBytes(32).toString("base64url")'; }
database_password="$(random)"
url() { echo "postgresql://vie_$1:$database_password@postgres:5432/vie_$2"; }

random > /admin/postgres-password
cat > /admin/setup.env <<SETTINGS
VIE_DATABASE_PASSWORD=$database_password
CORE_MIGRATION_DATABASE_URL=$(url core_owner core)
IMAGE_MIGRATION_DATABASE_URL=$(url image_owner image)
AI_MIGRATION_DATABASE_URL=$(url ai_owner ai)
SETTINGS
cat > /settings/services.env.new <<SETTINGS
CORE_DATABASE_URL=$(url core_app core)
IMAGE_DATABASE_URL=$(url image_app image)
AI_DATABASE_URL=$(url ai_app ai)
IMAGE_LINK_SECRET=$(random)
INTERNAL_AUTH_SECRET=$(random)
SETTINGS

# PostgreSQL reads its password as its own user, 999. The services run as the user "node".
chown 999 /admin/postgres-password
chown node /settings/services.env.new
# Last, so a start that was stopped halfway begins again.
mv /settings/services.env.new /settings/services.env
echo "Created new passwords."
