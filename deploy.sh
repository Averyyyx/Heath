#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
  echo "Docker Engine and the Docker Compose plugin are required." >&2
  exit 1
fi

for command_name in openssl curl; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    echo "$command_name is required to generate secrets and verify HTTPS readiness." >&2
    exit 1
  fi
done

if [[ ! -f .env ]]; then
  read -r -p "Public domain for Hearth (DNS A/AAAA must point to this server): " domain
  if [[ -z "$domain" || "$domain" == *"/"* || "$domain" == *" "* ]]; then
    echo "A valid hostname is required." >&2
    exit 1
  fi
  read -r -p "ACME contact email for TLS certificate notices: " acme_email
  if [[ -z "$acme_email" || "$acme_email" != *@* ]]; then
    echo "A valid ACME contact email is required." >&2
    exit 1
  fi
  session_secret="$(openssl rand -hex 48)"
  jwt_secret="$(openssl rand -hex 48)"
  redis_password="$(openssl rand -hex 32)"
  umask 077
  cat > .env <<EOF
HEARTH_DOMAIN=$domain
ACME_EMAIL=$acme_email
SESSION_SECRET=$session_secret
JWT_SECRET=$jwt_secret
REDIS_PASSWORD=$redis_password
EOF
  echo "Created .env with unique secrets (file permissions restricted). Keep it private and back it up securely."
fi

docker compose config --quiet
docker compose up -d --build

domain="$(sed -n 's/^HEARTH_DOMAIN=//p' .env | tail -n 1)"
if [[ -z "$domain" ]]; then
  echo "HEARTH_DOMAIN is missing from .env." >&2
  exit 1
fi

echo "Hearth deployment started. Waiting for HTTPS readiness at https://$domain/readyz"
for attempt in $(seq 1 30); do
  if curl --fail --silent --show-error "https://$domain/readyz"; then
    echo
    echo "Hearth is ready at https://$domain"
    exit 0
  fi
  sleep 10
done

echo "The service did not become ready in 5 minutes. Inspect: docker compose logs --tail=200 hearth caddy redis" >&2
exit 1
