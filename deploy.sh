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

is_ipv4() {
  local octets
  local IFS='.'
  read -r -a octets <<< "$1"
  [[ ${#octets[@]} -eq 4 ]] || return 1
  for octet in "${octets[@]}"; do
    [[ "$octet" =~ ^[0-9]{1,3}$ ]] || return 1
    (( 10#$octet <= 255 )) || return 1
  done
}

if [[ ! -f .env ]]; then
  read -r -p "Public domain for Hearth (DNS A/AAAA must point to this server): " domain
  if [[ -z "$domain" || ! "$domain" =~ ^[A-Za-z0-9.-]+$ || "$domain" == .* || "$domain" == *. ]]; then
    echo "A valid hostname is required." >&2
    exit 1
  fi
  read -r -p "ACME contact email for TLS certificate notices: " acme_email
  if [[ -z "$acme_email" || "$acme_email" != *@* ]]; then
    echo "A valid ACME contact email is required." >&2
    exit 1
  fi
  read -r -p "TURN hostname (DNS-only A record) [turn.$domain]: " turn_domain
  turn_domain="${turn_domain:-turn.$domain}"
  if [[ ! "$turn_domain" =~ ^[A-Za-z0-9.-]+$ || "$turn_domain" == .* || "$turn_domain" == *. ]]; then
    echo "A valid TURN hostname is required." >&2
    exit 1
  fi
  read -r -p "Public IPv4 address of this host for TURN relay traffic: " turn_external_ip
  if ! is_ipv4 "$turn_external_ip"; then
    echo "A valid public IPv4 address is required for TURN." >&2
    exit 1
  fi

  session_secret="$(openssl rand -hex 48)"
  jwt_secret="$(openssl rand -hex 48)"
  redis_password="$(openssl rand -hex 32)"
  turn_shared_secret="$(openssl rand -hex 48)"
  turn_domain="turn.$domain"
  umask 077
  cat > .env <<EOF
HEARTH_DOMAIN=$domain
TURN_DOMAIN=$turn_domain
ACME_EMAIL=$acme_email
SESSION_SECRET=$session_secret
JWT_SECRET=$jwt_secret
REDIS_PASSWORD=$redis_password
TURN_EXTERNAL_IP=$turn_external_ip
TURN_SHARED_SECRET=$turn_shared_secret
EOF
  echo "Created .env with unique secrets (file permissions restricted). Keep it private and back it up securely."
fi

# Upgrade an existing single-host deployment by adding TURN configuration without
# rotating its existing session, JWT, or Redis secrets.
domain="$(sed -n 's/^HEARTH_DOMAIN=//p' .env | tail -n 1)"
turn_domain="$(sed -n 's/^TURN_DOMAIN=//p' .env | tail -n 1)"
if [[ -z "$turn_domain" ]]; then
  turn_domain="turn.$domain"
  printf 'TURN_DOMAIN=%s\n' "$turn_domain" >> .env
fi
turn_external_ip="$(sed -n 's/^TURN_EXTERNAL_IP=//p' .env | tail -n 1)"
if ! is_ipv4 "$turn_external_ip"; then
  read -r -p "Public IPv4 address of this host for TURN relay traffic: " turn_external_ip
  if ! is_ipv4 "$turn_external_ip"; then
    echo "A valid public IPv4 address is required for TURN." >&2
    exit 1
  fi
  sed -i '/^TURN_EXTERNAL_IP=/d' .env
  printf 'TURN_EXTERNAL_IP=%s\n' "$turn_external_ip" >> .env
fi

turn_shared_secret="$(sed -n 's/^TURN_SHARED_SECRET=//p' .env | tail -n 1)"
if [[ -z "$turn_shared_secret" ]]; then
  turn_shared_secret="$(openssl rand -hex 48)"
  printf 'TURN_SHARED_SECRET=%s\n' "$turn_shared_secret" >> .env
fi
chmod 600 .env

domain="$(sed -n 's/^HEARTH_DOMAIN=//p' .env | tail -n 1)"
if [[ -z "$domain" ]]; then
  echo "HEARTH_DOMAIN is missing from .env." >&2
  exit 1
fi

docker compose config --quiet
docker compose up -d --build

echo "Ensure DNS-only A record $turn_domain points to $turn_external_ip (do not proxy TURN through a web CDN)."
echo "Hearth deployment started. Waiting for HTTPS readiness at https://$domain/readyz"
for attempt in $(seq 1 30); do
  if curl --fail --silent --show-error "https://$domain/readyz"; then
    echo
    echo "Hearth is ready at https://$domain"
    echo "Open firewall TCP 3478 and UDP 3478, 49160-49200 for TURN voice relay."
    exit 0
  fi
  sleep 10
done

echo "The service did not become ready in 5 minutes. Inspect: docker compose logs --tail=200 hearth caddy redis clamav coturn" >&2
exit 1
