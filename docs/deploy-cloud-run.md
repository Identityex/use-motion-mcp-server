# Hosting the Motion MCP server on Google Cloud Run

This runs the server over HTTP so Claude (claude.ai, Claude Desktop, mobile, Claude Code) can use it as a remote custom connector.

## How access is protected

The server acts with your Motion API key, so the HTTP transport will not start unless at least one of these is set:

| Option | Env vars | Use it for |
| --- | --- | --- |
| Built-in OAuth sign-in | `MCP_OAUTH_PASSWORD`, `MCP_OAUTH_SECRET` | Claude custom connectors (claude.ai, Desktop, mobile). They only speak OAuth. |
| Static bearer token | `MCP_AUTH_TOKEN` | Clients that let you set a header: Claude Code, MCP Inspector, curl. |

Both can be on at once.

**Built-in OAuth** is a minimal single-owner OAuth 2.1 server inside this app (dynamic client registration, authorization code with PKCE S256, refresh tokens). When Claude connects, your browser opens a sign-in page on your server that asks for `MCP_OAUTH_PASSWORD`. There is no user database: client ids, codes and tokens are HMAC-signed with `MCP_OAUTH_SECRET`, so the service can scale to zero and run on several instances.

Trade-offs, compared with putting a full identity provider (Google, Auth0, WorkOS) in front:

- Simple to run: two secrets, no extra service, works on Cloud Run as is.
- Security rests on the password. Use a long, unique one. Wrong guesses are limited to 10 per IP and 50 in total per 15 minutes on each instance.
- Issued tokens can't be revoked one by one. Access tokens last 1 hour (`MCP_OAUTH_ACCESS_TTL`) and refresh tokens 30 days (`MCP_OAUTH_REFRESH_TTL`). To sign every client out, rotate `MCP_OAUTH_SECRET` and redeploy.
- Only redirect hosts in `MCP_OAUTH_REDIRECT_HOSTS` can register (default `claude.ai`, `claude.com`, `localhost`, `127.0.0.1`), so the sign-in page can only send codes back to Claude.
- Authorization codes are single use per instance and expire after 2 minutes, and PKCE is required.

`MCP_ALLOW_UNAUTHENTICATED=true` turns protection off. Use it only on your own machine, never on a public address.

## What doesn't carry over to Cloud Run

Cloud Run's disk is temporary. Files the server writes under `.claude/motion/` (workspace settings set with `motion_workspace_set_default`, saved context, generated docs, local task copies) are lost when an instance stops. Motion itself is unaffected.

- Set `MOTION_WORKSPACE_ID` so the default workspace survives restarts.
- If you want the local files kept, mount a Cloud Storage bucket at `/app/.claude/motion` with a Cloud Run volume mount.

## Deploy with the script

The quickest way is `scripts/deploy-cloud-run.sh`. Run it on your own computer from the repository root, with the [`gcloud` CLI](https://cloud.google.com/sdk/docs/install) installed and signed in (`gcloud auth login`):

```bash
PROJECT_ID=your-project-id ./scripts/deploy-cloud-run.sh
```

It shows the project, region and service it will use and asks before changing anything. Then it:

1. Enables the Cloud Run, Secret Manager, Cloud Build and Artifact Registry APIs.
2. Asks for your Motion API key and a sign-in password (12+ characters) with hidden input, and stores them in Secret Manager. It generates the token signing key and a bearer token for Claude Code itself. Values are passed to `gcloud` on stdin, never on the command line.
3. Creates a `motion-mcp` service account that can read only those secrets.
4. Builds the container with Cloud Build and deploys it to Cloud Run (scales to zero, at most 2 instances).
5. Pins `MCP_PUBLIC_URL`, checks `/healthz` and prints the connector address.

Running it again redeploys the current code. It offers to keep the stored API key and password, and always keeps the signing key and token, so Claude stays signed in.

Settings, all optional: `REGION` (default `northamerica-northeast2`), `SERVICE` (default `motion-mcp`), `MOTION_WORKSPACE_ID`, `MOTION_IS_TEAM_ACCOUNT=true`, `CREATE_STATIC_TOKEN=false` to skip the Claude Code token.

`.gcloudignore` keeps `.env` files, your local `.claude/` data, `node_modules` and build output out of the upload.

If a step fails (for example your organization restricts public Cloud Run services or Cloud Build permissions), the `gcloud` error says what is missing. Fix that and run the script again; every step is safe to repeat.

## Deploy by hand

You need the `gcloud` CLI signed in to the Google Cloud project you want to use. These are the same steps the script runs; nothing below runs on its own.

```bash
PROJECT_ID=your-project-id
REGION=northamerica-northeast2   # Toronto; pick any Cloud Run region
SERVICE=motion-mcp
SA=motion-mcp@${PROJECT_ID}.iam.gserviceaccount.com

gcloud config set project "$PROJECT_ID"
gcloud services enable run.googleapis.com secretmanager.googleapis.com \
  cloudbuild.googleapis.com artifactregistry.googleapis.com
```

### 1. Store the secrets in Secret Manager

```bash
# Your Motion API key
printf '%s' 'YOUR_MOTION_API_KEY' | gcloud secrets create motion-api-key --data-file=-

# The password you'll type on the sign-in page (12+ characters, unique)
printf '%s' 'A LONG UNIQUE PASSWORD' | gcloud secrets create motion-mcp-password --data-file=-

# Token signing key
openssl rand -hex 32 | tr -d '\n' | gcloud secrets create motion-mcp-oauth-secret --data-file=-

# Optional: static bearer token for Claude Code
openssl rand -hex 32 | tr -d '\n' | gcloud secrets create motion-mcp-token --data-file=-
```

### 2. Create a service account that can read only these secrets

```bash
gcloud iam service-accounts create motion-mcp --display-name="Motion MCP server"

for SECRET in motion-api-key motion-mcp-password motion-mcp-oauth-secret motion-mcp-token; do
  gcloud secrets add-iam-policy-binding "$SECRET" \
    --member="serviceAccount:${SA}" \
    --role="roles/secretmanager.secretAccessor"
done
```

### 3. Deploy from source

From the repository root:

```bash
gcloud run deploy "$SERVICE" \
  --source . \
  --region "$REGION" \
  --service-account "$SA" \
  --allow-unauthenticated \
  --min-instances 0 \
  --max-instances 2 \
  --memory 512Mi \
  --set-env-vars MCP_TRANSPORT=http,MOTION_IS_TEAM_ACCOUNT=false \
  --set-secrets MOTION_API_KEY=motion-api-key:latest,MCP_OAUTH_PASSWORD=motion-mcp-password:latest,MCP_OAUTH_SECRET=motion-mcp-oauth-secret:latest,MCP_AUTH_TOKEN=motion-mcp-token:latest
```

Leave `MCP_AUTH_TOKEN=...` out of `--set-secrets` if you skipped the optional token. Add `MOTION_WORKSPACE_ID=...` to `--set-env-vars` to pin a workspace.

`--allow-unauthenticated` only means Cloud Run's own IAM check is off, because Claude can't send Google identity tokens. The app still rejects every MCP call without a valid token. If your organization blocks public Cloud Run services, an admin has to allow this one.

The container listens on Cloud Run's `PORT` automatically.

### 4. Pin the public URL

```bash
URL=$(gcloud run services describe "$SERVICE" --region "$REGION" --format='value(status.url)')
gcloud run services update "$SERVICE" --region "$REGION" --update-env-vars MCP_PUBLIC_URL="$URL"
curl "$URL/healthz"   # {"status":"ok"}
```

Without `MCP_PUBLIC_URL` the server works out its address from each request, which also works on Cloud Run, but pinning it keeps the OAuth issuer stable.

## Connect Claude

**claude.ai, Claude Desktop and mobile:** Settings > Connectors > Add custom connector. Use `https://YOUR-SERVICE-URL/mcp` as the URL and leave the OAuth client fields empty (Claude registers itself). When you click Connect, the sign-in page opens; enter your `MCP_OAUTH_PASSWORD`.

**Claude Code:**

```bash
TOKEN=$(gcloud secrets versions access latest --secret=motion-mcp-token)
claude mcp add --transport http motion "$URL/mcp" --header "Authorization: Bearer $TOKEN"
```

Claude Code can also use the OAuth sign-in instead: add the server without `--header` and run `/mcp` to sign in.

## Endpoints

| Path | Purpose |
| --- | --- |
| `POST /mcp` | MCP Streamable HTTP endpoint (stateless, JSON responses). `POST /` also works for older configs. |
| `GET /healthz` | Health check, no auth |
| `GET /.well-known/oauth-protected-resource[/mcp]` | Protected resource metadata (RFC 9728) |
| `GET /.well-known/oauth-authorization-server` | Authorization server metadata (RFC 8414) |
| `POST /register` | Dynamic client registration (RFC 7591) |
| `GET/POST /authorize` | Sign-in page |
| `POST /token` | Token endpoint |

## Rotating secrets

- New password: add a version to `motion-mcp-password`, then start a new revision so instances reload secrets: `gcloud run services update "$SERVICE" --region "$REGION" --update-labels rotated=$(date +%s)`. Existing tokens keep working until they expire.
- Sign everything out: add a new version to `motion-mcp-oauth-secret` and start a new revision the same way. Claude will ask you to sign in again.
