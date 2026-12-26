#!/usr/bin/env bash
# Creates random passwords and secrets on the first start. Later starts keep them, and add only a
# secret that a new version of VIE needs.
#   /admin:              for PostgreSQL and the database setup only.
#   /settings/<service>: for one service only. No service can read the secrets of another one.
set -euo pipefail
umask 077

random() { node -p 'require("node:crypto").randomBytes(32).toString("base64url")'; }
url() { echo "postgresql://vie_$1_$2:$3@postgres:5432/vie_$1"; }

# Opens the saved keys of AI platforms. With another value, all of them would be lost, so this
# never changes one that is there. The file is replaced at once, so it is never half written.
add_ai_keys_secret() {
  local file=/settings/ai/service.env
  if grep --quiet '^AI_KEYS_SECRET=' "$file"; then return; fi
  cp --preserve "$file" "$file.new"
  echo "AI_KEYS_SECRET=$(random)" >> "$file.new"
  mv "$file.new" "$file"
  echo "Added the secret for the keys of AI platforms."
}

if [ -f /settings/complete ]; then
  echo "The passwords already exist."
  add_ai_keys_secret
  exit 0
fi

# PostgreSQL keeps the administrator password of its first start, so this one never changes.
# It reads the file as its own user, 999.
if [ ! -f /admin/postgres-password ]; then
  random > /admin/postgres-password.new
  chown 999 /admin/postgres-password.new
  mv /admin/postgres-password.new /admin/postgres-password
fi

# The databases step gives these passwords to the database users, also to users that already exist.
internal_secret="$(random)"
: > /admin/setup.env
for service in core image ai; do
  owner_password="$(random)"
  app_password="$(random)"
  cat >> /admin/setup.env <<SETTINGS
VIE_${service^^}_OWNER_PASSWORD=$owner_password
VIE_${service^^}_APP_PASSWORD=$app_password
${service^^}_MIGRATION_DATABASE_URL=$(url "$service" owner "$owner_password")
SETTINGS
  mkdir -p "/settings/$service"
  file="/settings/$service/service.env"
  # Everything gets a new value, except this one.
  kept="$(grep '^AI_KEYS_SECRET=' "$file" 2>/dev/null || true)"
  cat > "$file.new" <<SETTINGS
${service^^}_DATABASE_URL=$(url "$service" app "$app_password")
INTERNAL_AUTH_SECRET=$internal_secret
$kept
SETTINGS
  mv "$file.new" "$file"
done
echo "IMAGE_LINK_SECRET=$(random)" >> /settings/image/service.env
add_ai_keys_secret
# The services run as the user "node".
chown -R node /settings/core /settings/image /settings/ai

# Until December 2026, one file had the secrets of all services.
rm -f /settings/services.env
# Last, so a start that was stopped halfway begins again.
touch /settings/complete
echo "Created new passwords."
