#!/usr/bin/env bash
#
# Deploy the Motion MCP server to Google Cloud Run as a remote connector.
#
# Run it from your own computer, signed in to gcloud:
#
#   ./scripts/deploy-cloud-run.sh
#
# It asks for your Motion API key and a sign-in password with hidden input,
# keeps them in Secret Manager, deploys the service and prints the address
# to add in Claude. Running it again redeploys and keeps the stored secrets
# unless you choose to replace them.
#
# Optional settings (environment variables):
#   PROJECT_ID              Google Cloud project (default: gcloud's current project)
#   REGION                  Cloud Run region (default: northamerica-northeast2, Toronto)
#   SERVICE                 Cloud Run service name (default: motion-mcp)
#   MOTION_WORKSPACE_ID     Default Motion workspace to pin (optional)
#   MOTION_IS_TEAM_ACCOUNT  true for Motion team accounts (default: false)
#   CREATE_STATIC_TOKEN     true to also make a bearer token for Claude Code (default: true)
#   ASSUME_YES              true to skip the "go ahead?" question (default: false)

set -euo pipefail

REGION="${REGION:-northamerica-northeast2}"
SERVICE="${SERVICE:-motion-mcp}"
MOTION_IS_TEAM_ACCOUNT="${MOTION_IS_TEAM_ACCOUNT:-false}"
CREATE_STATIC_TOKEN="${CREATE_STATIC_TOKEN:-true}"
ASSUME_YES="${ASSUME_YES:-false}"

SECRET_API_KEY="motion-api-key"
SECRET_PASSWORD="motion-mcp-password"
SECRET_OAUTH="motion-mcp-oauth-secret"
SECRET_TOKEN="motion-mcp-token"

say() { printf '%s\n' "$*"; }
step() { printf '\n==> %s\n' "$*"; }
fail() { printf 'Error: %s\n' "$*" >&2; exit 1; }

# Questions are read from the terminal so the script also works when piped.
ask() { # ask "Question" -> answer in REPLY
  printf '%s ' "$1" > /dev/tty
  IFS= read -r REPLY < /dev/tty || REPLY=""
}

ask_secret() { # ask_secret "Prompt" -> value in REPLY, not echoed
  printf '%s ' "$1" > /dev/tty
  IFS= read -rs REPLY < /dev/tty || REPLY=""
  printf '\n' > /dev/tty
}

yes_no() { # yes_no y|n "Question"  (first argument is the answer for Enter)
  local default="$1" question="$2" hint="[y/N]"
  if [[ "$default" == "y" ]]; then hint="[Y/n]"; fi
  ask "$question $hint"
  case "$REPLY" in
    [Yy]|[Yy][Ee][Ss]) return 0 ;;
    "") [[ "$default" == "y" ]] ;;
    *) return 1 ;;
  esac
}

is_true() { [[ "$1" == "true" || "$1" == "1" || "$1" == "yes" ]]; }

secret_exists() {
  gcloud secrets describe "$1" --project "$PROJECT_ID" >/dev/null 2>&1
}

# Store a value as a new secret, or as a new version of an existing one.
# The value goes through stdin so it never appears in a command line.
store_secret() { # store_secret name value
  local name="$1" value="$2"
  if secret_exists "$name"; then
    printf '%s' "$value" | gcloud secrets versions add "$name" \
      --project "$PROJECT_ID" --data-file=- >/dev/null
    say "    Added a new version of $name."
  else
    printf '%s' "$value" | gcloud secrets create "$name" \
      --project "$PROJECT_ID" --replication-policy=automatic --data-file=- >/dev/null
    say "    Created $name."
  fi
}

# ---------------------------------------------------------------------------
# Checks

cd "$(dirname "$0")/.."
[[ -f Dockerfile && -f package.json ]] || fail "run this from the use-motion-mcp-server repository."

command -v gcloud >/dev/null 2>&1 || fail "the gcloud CLI isn't installed. See https://cloud.google.com/sdk/docs/install"
command -v openssl >/dev/null 2>&1 || fail "openssl isn't installed."
[[ -r /dev/tty ]] || fail "this script asks questions, so run it in a terminal."

ACCOUNT="$(gcloud auth list --filter=status:ACTIVE --format='value(account)' 2>/dev/null | head -n1)"
[[ -n "$ACCOUNT" ]] || fail "gcloud isn't signed in. Run: gcloud auth login"

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null || true)}"
[[ -n "$PROJECT_ID" && "$PROJECT_ID" != "(unset)" ]] || \
  fail "no Google Cloud project chosen. Run: PROJECT_ID=your-project-id $0"

SA_NAME="$SERVICE"
SA="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"

say "This will set up the Motion MCP server on Cloud Run:"
say "  Signed in as:  $ACCOUNT"
say "  Project:       $PROJECT_ID"
say "  Region:        $REGION"
say "  Service:       $SERVICE"
say ""
say "It enables the Cloud Run, Secret Manager, Cloud Build and Artifact Registry"
say "APIs, stores your secrets in Secret Manager, creates a service account that"
say "can read only those secrets, builds the container and deploys it."
say "Cloud Run and Cloud Build usage is billed to this project; the service"
say "scales to zero, so it costs little or nothing while idle."

if ! is_true "$ASSUME_YES"; then
  yes_no n "Go ahead?" || { say "Stopped. Nothing was changed."; exit 0; }
fi

# ---------------------------------------------------------------------------
step "Enabling APIs (this can take a minute the first time)"
gcloud services enable run.googleapis.com secretmanager.googleapis.com \
  cloudbuild.googleapis.com artifactregistry.googleapis.com \
  --project "$PROJECT_ID"

# ---------------------------------------------------------------------------
step "Storing secrets in Secret Manager"

if secret_exists "$SECRET_API_KEY" && yes_no y "  Keep the Motion API key already stored?"; then
  say "    Keeping $SECRET_API_KEY."
else
  say "  Your Motion API key is in Motion under Settings > API."
  while :; do
    ask_secret "  Motion API key (hidden):"
    [[ -n "$REPLY" ]] && break
    say "  The key can't be empty."
  done
  store_secret "$SECRET_API_KEY" "$REPLY"
  REPLY=""
fi

if secret_exists "$SECRET_PASSWORD" && yes_no y "  Keep the sign-in password already stored?"; then
  say "    Keeping $SECRET_PASSWORD."
else
  say "  Choose the password you'll type when Claude connects (12 or more characters)."
  while :; do
    ask_secret "  New sign-in password (hidden):"
    PASSWORD="$REPLY"
    if (( ${#PASSWORD} < 12 )); then
      say "  That's shorter than 12 characters. Try again."
      continue
    fi
    ask_secret "  Same password again:"
    [[ "$REPLY" == "$PASSWORD" ]] && break
    say "  The two didn't match. Try again."
  done
  store_secret "$SECRET_PASSWORD" "$PASSWORD"
  PASSWORD=""
  REPLY=""
fi

if secret_exists "$SECRET_OAUTH"; then
  say "    Keeping $SECRET_OAUTH."
else
  store_secret "$SECRET_OAUTH" "$(openssl rand -hex 32)"
fi

SECRETS="MOTION_API_KEY=${SECRET_API_KEY}:latest,MCP_OAUTH_PASSWORD=${SECRET_PASSWORD}:latest,MCP_OAUTH_SECRET=${SECRET_OAUTH}:latest"
ALL_SECRETS=("$SECRET_API_KEY" "$SECRET_PASSWORD" "$SECRET_OAUTH")

if is_true "$CREATE_STATIC_TOKEN"; then
  if secret_exists "$SECRET_TOKEN"; then
    say "    Keeping $SECRET_TOKEN."
  else
    store_secret "$SECRET_TOKEN" "$(openssl rand -hex 32)"
  fi
  SECRETS="${SECRETS},MCP_AUTH_TOKEN=${SECRET_TOKEN}:latest"
  ALL_SECRETS+=("$SECRET_TOKEN")
fi

# ---------------------------------------------------------------------------
step "Setting up the service account $SA"

if gcloud iam service-accounts describe "$SA" --project "$PROJECT_ID" >/dev/null 2>&1; then
  say "    It already exists."
else
  gcloud iam service-accounts create "$SA_NAME" \
    --project "$PROJECT_ID" --display-name="Motion MCP server" >/dev/null
  say "    Created it."
  # New service accounts can take a few seconds to be usable in IAM bindings.
  sleep 10
fi

for secret in "${ALL_SECRETS[@]}"; do
  gcloud secrets add-iam-policy-binding "$secret" \
    --project "$PROJECT_ID" \
    --member="serviceAccount:${SA}" \
    --role="roles/secretmanager.secretAccessor" >/dev/null
done
say "    It can read: ${ALL_SECRETS[*]}"

# ---------------------------------------------------------------------------
step "Building and deploying (usually 3 to 6 minutes)"

ENV_VARS="MCP_TRANSPORT=http,MOTION_IS_TEAM_ACCOUNT=${MOTION_IS_TEAM_ACCOUNT}"
if [[ -n "${MOTION_WORKSPACE_ID:-}" ]]; then
  ENV_VARS="${ENV_VARS},MOTION_WORKSPACE_ID=${MOTION_WORKSPACE_ID}"
fi

# On a redeploy the address is already known, so keep it pinned in the same revision.
EXISTING_URL="$(gcloud run services describe "$SERVICE" --project "$PROJECT_ID" \
  --region "$REGION" --format='value(status.url)' 2>/dev/null || true)"
if [[ -n "$EXISTING_URL" ]]; then
  ENV_VARS="${ENV_VARS},MCP_PUBLIC_URL=${EXISTING_URL}"
fi

gcloud run deploy "$SERVICE" \
  --project "$PROJECT_ID" \
  --region "$REGION" \
  --source . \
  --service-account "$SA" \
  --allow-unauthenticated \
  --min-instances 0 \
  --max-instances 2 \
  --memory 512Mi \
  --set-env-vars "$ENV_VARS" \
  --set-secrets "$SECRETS" \
  --quiet

URL="$(gcloud run services describe "$SERVICE" --project "$PROJECT_ID" \
  --region "$REGION" --format='value(status.url)')"
[[ -n "$URL" ]] || fail "the deploy finished but Cloud Run gave no address."

if [[ "$URL" != "$EXISTING_URL" ]]; then
  step "Pinning the public address"
  gcloud run services update "$SERVICE" \
    --project "$PROJECT_ID" --region "$REGION" \
    --update-env-vars "MCP_PUBLIC_URL=${URL}" --quiet >/dev/null
fi

# ---------------------------------------------------------------------------
step "Checking the service"
if command -v curl >/dev/null 2>&1; then
  if curl -fs --max-time 30 "${URL}/healthz" >/dev/null; then
    say "    Health check passed."
  else
    say "    The health check didn't answer yet. Try: curl ${URL}/healthz"
  fi
fi

cat <<EOF

Done. Your connector address is:

    ${URL}/mcp

To add it in Claude (claude.ai, desktop or mobile):
  Settings > Connectors > Add custom connector, paste the address above,
  leave the OAuth fields empty, then click Connect and enter your sign-in password.
EOF

if is_true "$CREATE_STATIC_TOKEN"; then
  cat <<EOF

For Claude Code, using the stored bearer token:
  claude mcp add --transport http motion "${URL}/mcp" \\
    --header "Authorization: Bearer \$(gcloud secrets versions access latest --secret=${SECRET_TOKEN} --project=${PROJECT_ID})"
EOF
fi
