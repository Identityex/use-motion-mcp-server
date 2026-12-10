// Minimal single-owner OAuth 2.1 authorization server for the HTTP transport.
//
// Implements what MCP clients such as Claude custom connectors need
// (MCP authorization spec 2025-06-18):
//   - Protected resource metadata (RFC 9728)
//   - Authorization server metadata (RFC 8414)
//   - Dynamic client registration (RFC 7591), public clients only
//   - Authorization code grant with mandatory PKCE S256, plus refresh tokens
//
// There is exactly one user: whoever knows MCP_OAUTH_PASSWORD. The sign-in page
// asks for that password before issuing an authorization code. All state lives
// in HMAC-signed tokens (see token-signer.ts), so nothing needs to be stored.

import { randomBytes } from 'crypto';
import { isLoopbackHost, OAuthSettings } from './auth-config.js';
import { createTokenSigner, nowSeconds, safeEqual, sha256Base64url, SignedPayload } from './token-signer.js';

export interface OAuthResponse {
  readonly status: number;
  readonly json?: unknown;
  readonly html?: string;
  readonly redirect?: string;
  readonly headers?: Readonly<Record<string, string>>;
}

interface ClientPayload extends SignedPayload {
  readonly typ: 'client';
  readonly ru: readonly string[];
  readonly n?: string;
  readonly iat: number;
}

interface CodePayload extends SignedPayload {
  readonly typ: 'code';
  readonly cid: string;
  readonly ru: string;
  readonly cc: string;
  readonly sc?: string;
  readonly exp: number;
  readonly jti: string;
}

interface GrantPayload extends SignedPayload {
  readonly typ: 'access' | 'refresh';
  readonly cid: string;
  readonly sc?: string;
  readonly exp: number;
}

export interface OAuthProvider {
  authorizationServerMetadata(baseUrl: string): Record<string, unknown>;
  protectedResourceMetadata(baseUrl: string, resourcePath: string): Record<string, unknown>;
  register(body: unknown): OAuthResponse;
  authorizePage(params: URLSearchParams): OAuthResponse;
  authorizeSubmit(form: URLSearchParams, clientIp: string, baseUrl: string): OAuthResponse;
  token(form: URLSearchParams): OAuthResponse;
  verifyAccessToken(token: string): boolean;
}

const CODE_TTL_SECONDS = 120;
const MAX_REDIRECT_URIS = 5;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES_PER_IP = 10;
const MAX_FAILURES_TOTAL = 50;

export const SCOPE = 'motion';

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch);

const oauthError = (status: number, error: string, description: string): OAuthResponse => ({
  status,
  json: { error, error_description: description },
  headers: { 'Cache-Control': 'no-store' },
});

const errorPage = (status: number, message: string): OAuthResponse => ({
  status,
  html: page('Cannot sign in', `<p class="error">${escapeHtml(message)}</p>`),
});

function page(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 26rem; margin: 4rem auto; padding: 0 1rem; color: #1f1f1f; }
  h1 { font-size: 1.3rem; }
  label { display: block; margin: 1rem 0 .3rem; }
  input[type=password] { width: 100%; padding: .6rem; font-size: 1rem; box-sizing: border-box; }
  button { margin-top: 1rem; padding: .6rem 1.2rem; font-size: 1rem; }
  .error { color: #b00020; }
  .muted { color: #555; font-size: .9rem; }
</style>
</head>
<body>
<h1>${escapeHtml(title)}</h1>
${body}
</body>
</html>`;
}

function validateRedirectUri(raw: unknown, allowedHosts: readonly string[]): string | undefined {
  if (typeof raw !== 'string' || raw.length > 512) return undefined;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  if (url.hash || url.username || url.password) return undefined;
  const host = url.hostname.toLowerCase();
  if (!allowedHosts.includes(host)) return undefined;
  if (url.protocol === 'https:') return url.href;
  if (url.protocol === 'http:' && isLoopbackHost(host)) return url.href;
  return undefined;
}

function appendQuery(uri: string, params: Record<string, string | undefined>): string {
  const url = new URL(uri);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, value);
  }
  return url.href;
}

/** Fixed-window counter of failed password attempts, per instance. */
function createFailureLimiter(now: () => number = Date.now) {
  const perIp = new Map<string, { count: number; resetAt: number }>();
  let total = { count: 0, resetAt: now() + FAILURE_WINDOW_MS };

  const bucket = (ip: string) => {
    const t = now();
    const existing = perIp.get(ip);
    if (!existing || existing.resetAt <= t) {
      const fresh = { count: 0, resetAt: t + FAILURE_WINDOW_MS };
      perIp.set(ip, fresh);
      return fresh;
    }
    return existing;
  };

  const totalBucket = () => {
    const t = now();
    if (total.resetAt <= t) total = { count: 0, resetAt: t + FAILURE_WINDOW_MS };
    return total;
  };

  return {
    blocked(ip: string): boolean {
      return bucket(ip).count >= MAX_FAILURES_PER_IP || totalBucket().count >= MAX_FAILURES_TOTAL;
    },
    recordFailure(ip: string): void {
      bucket(ip).count += 1;
      totalBucket().count += 1;
      if (perIp.size > 10_000) {
        const t = now();
        for (const [key, value] of perIp) if (value.resetAt <= t) perIp.delete(key);
      }
    },
  };
}

export function createOAuthProvider(settings: OAuthSettings, clock: () => number = nowSeconds): OAuthProvider {
  const signer = createTokenSigner(settings.signingSecret, clock);
  const limiter = createFailureLimiter();
  // Authorization codes are single use. This is per instance; across instances
  // the short code lifetime plus PKCE limits what a replay could achieve.
  const usedCodes = new Map<string, number>();

  const markCodeUsed = (jti: string, exp: number): boolean => {
    const t = clock();
    for (const [key, expiry] of usedCodes) if (expiry <= t) usedCodes.delete(key);
    if (usedCodes.has(jti)) return false;
    usedCodes.set(jti, exp);
    return true;
  };

  const lookupClient = (clientId: string | null): ClientPayload | undefined =>
    clientId ? signer.verify<ClientPayload>(clientId, 'client') : undefined;

  interface AuthorizeRequest {
    readonly clientId: string;
    readonly client: ClientPayload;
    readonly redirectUri: string;
    readonly state?: string;
    readonly codeChallenge: string;
    readonly scope?: string;
  }

  /** Validates authorize parameters. Returns either the parsed request or a response to send. */
  const parseAuthorize = (params: URLSearchParams): AuthorizeRequest | OAuthResponse => {
    const clientId = params.get('client_id');
    const client = lookupClient(clientId);
    if (!clientId || !client) return errorPage(400, 'This app is not registered with this server. Try connecting again.');

    const requested = params.get('redirect_uri');
    const redirectUri = requested ?? (client.ru.length === 1 ? client.ru[0] : undefined);
    if (!redirectUri || !client.ru.includes(redirectUri)) {
      return errorPage(400, 'The redirect address does not match the registered app.');
    }

    const state = params.get('state') ?? undefined;
    const fail = (error: string, description: string): OAuthResponse => ({
      status: 302,
      redirect: appendQuery(redirectUri, { error, error_description: description, state }),
    });

    if (params.get('response_type') !== 'code') return fail('unsupported_response_type', 'Only response_type=code is supported');
    const codeChallenge = params.get('code_challenge');
    if (!codeChallenge || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) {
      return fail('invalid_request', 'A PKCE code_challenge is required');
    }
    if (params.get('code_challenge_method') !== 'S256') {
      return fail('invalid_request', 'code_challenge_method must be S256');
    }
    const scope = params.get('scope') ?? undefined;
    if (scope !== undefined && scope.length > 200) return fail('invalid_scope', 'Scope is too long');

    return {
      clientId,
      client,
      redirectUri,
      codeChallenge,
      ...(state !== undefined ? { state } : {}),
      ...(scope ? { scope } : {}),
    };
  };

  const isResponse = (value: AuthorizeRequest | OAuthResponse): value is OAuthResponse => 'status' in value;

  const signInForm = (request: AuthorizeRequest, message?: string): string => {
    const hidden: Record<string, string | undefined> = {
      response_type: 'code',
      client_id: request.clientId,
      redirect_uri: request.redirectUri,
      code_challenge: request.codeChallenge,
      code_challenge_method: 'S256',
      state: request.state,
      scope: request.scope,
    };
    const inputs = Object.entries(hidden)
      .filter((entry): entry is [string, string] => entry[1] !== undefined)
      .map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`)
      .join('\n');
    const appName = request.client.n ? escapeHtml(request.client.n) : 'An app';
    const host = escapeHtml(new URL(request.redirectUri).host);
    return page(
      'Connect to your Motion server',
      `<p>${appName} (returning to <strong>${host}</strong>) wants to use your Motion projects and tasks through this server.</p>
${message ? `<p class="error">${escapeHtml(message)}</p>` : ''}
<form method="post" action="/authorize" autocomplete="off">
${inputs}
<label for="password">Server password</label>
<input id="password" name="password" type="password" required autofocus>
<button type="submit">Allow access</button>
</form>
<p class="muted">Only continue if you started this connection yourself.</p>`,
    );
  };

  const issueTokens = (cid: string, scope: string | undefined): OAuthResponse => {
    const t = clock();
    const accessToken = signer.sign({
      typ: 'access',
      cid,
      ...(scope ? { sc: scope } : {}),
      exp: t + settings.accessTokenTtlSeconds,
      jti: randomBytes(8).toString('base64url'),
    });
    const refreshToken = signer.sign({
      typ: 'refresh',
      cid,
      ...(scope ? { sc: scope } : {}),
      exp: t + settings.refreshTokenTtlSeconds,
      jti: randomBytes(8).toString('base64url'),
    });
    return {
      status: 200,
      json: {
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: settings.accessTokenTtlSeconds,
        refresh_token: refreshToken,
        ...(scope ? { scope } : {}),
      },
      headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
    };
  };

  return {
    authorizationServerMetadata(baseUrl) {
      return {
        issuer: baseUrl,
        authorization_endpoint: `${baseUrl}/authorize`,
        token_endpoint: `${baseUrl}/token`,
        registration_endpoint: `${baseUrl}/register`,
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['none'],
        scopes_supported: [SCOPE],
        authorization_response_iss_parameter_supported: true,
      };
    },

    protectedResourceMetadata(baseUrl, resourcePath) {
      return {
        resource: `${baseUrl}${resourcePath}`,
        authorization_servers: [baseUrl],
        bearer_methods_supported: ['header'],
        scopes_supported: [SCOPE],
        resource_name: 'Motion MCP Server',
      };
    },

    register(body) {
      if (!body || typeof body !== 'object') {
        return oauthError(400, 'invalid_client_metadata', 'Expected a JSON body');
      }
      const metadata = body as Record<string, unknown>;
      const uris = metadata.redirect_uris;
      if (!Array.isArray(uris) || uris.length === 0 || uris.length > MAX_REDIRECT_URIS) {
        return oauthError(400, 'invalid_redirect_uri', 'redirect_uris must list 1 to 5 addresses');
      }
      const validated: string[] = [];
      for (const uri of uris) {
        const ok = validateRedirectUri(uri, settings.allowedRedirectHosts);
        if (!ok) {
          return oauthError(400, 'invalid_redirect_uri', `Redirect address not allowed: ${String(uri).slice(0, 200)}`);
        }
        validated.push(ok);
      }
      const name = typeof metadata.client_name === 'string' ? metadata.client_name.slice(0, 100) : undefined;
      const issuedAt = clock();
      const clientId = signer.sign({ typ: 'client', ru: validated, ...(name ? { n: name } : {}), iat: issuedAt });
      return {
        status: 201,
        json: {
          client_id: clientId,
          client_id_issued_at: issuedAt,
          redirect_uris: validated,
          ...(name ? { client_name: name } : {}),
          token_endpoint_auth_method: 'none',
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
        },
        headers: { 'Cache-Control': 'no-store' },
      };
    },

    authorizePage(params) {
      const parsed = parseAuthorize(params);
      if (isResponse(parsed)) return parsed;
      return { status: 200, html: signInForm(parsed) };
    },

    authorizeSubmit(form, clientIp, baseUrl) {
      const parsed = parseAuthorize(form);
      if (isResponse(parsed)) return parsed;

      if (limiter.blocked(clientIp)) {
        return { status: 429, html: signInForm(parsed, 'Too many wrong passwords. Wait 15 minutes and try again.') };
      }
      const password = form.get('password') ?? '';
      if (!safeEqual(password, settings.password)) {
        limiter.recordFailure(clientIp);
        return { status: 401, html: signInForm(parsed, 'That password is not right.') };
      }

      const code = signer.sign({
        typ: 'code',
        cid: sha256Base64url(parsed.clientId),
        ru: parsed.redirectUri,
        cc: parsed.codeChallenge,
        ...(parsed.scope ? { sc: parsed.scope } : {}),
        exp: clock() + CODE_TTL_SECONDS,
        jti: randomBytes(12).toString('base64url'),
      });
      return {
        status: 302,
        redirect: appendQuery(parsed.redirectUri, { code, state: parsed.state, iss: baseUrl }),
      };
    },

    token(form) {
      const grantType = form.get('grant_type');

      if (grantType === 'authorization_code') {
        const code = signer.verify<CodePayload>(form.get('code') ?? '', 'code');
        if (!code) return oauthError(400, 'invalid_grant', 'Authorization code is invalid or expired');

        const clientId = form.get('client_id');
        if (!clientId || !lookupClient(clientId) || sha256Base64url(clientId) !== code.cid) {
          return oauthError(400, 'invalid_grant', 'Code was issued to a different client');
        }
        const redirectUri = form.get('redirect_uri');
        if (redirectUri !== null && redirectUri !== code.ru) {
          return oauthError(400, 'invalid_grant', 'redirect_uri does not match');
        }
        const verifier = form.get('code_verifier') ?? '';
        if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || !safeEqual(sha256Base64url(verifier), code.cc)) {
          return oauthError(400, 'invalid_grant', 'PKCE verification failed');
        }
        if (!markCodeUsed(code.jti, code.exp)) {
          return oauthError(400, 'invalid_grant', 'Authorization code was already used');
        }
        return issueTokens(code.cid, code.sc);
      }

      if (grantType === 'refresh_token') {
        const refresh = signer.verify<GrantPayload>(form.get('refresh_token') ?? '', 'refresh');
        if (!refresh) return oauthError(400, 'invalid_grant', 'Refresh token is invalid or expired');
        const clientId = form.get('client_id');
        if (clientId !== null && sha256Base64url(clientId) !== refresh.cid) {
          return oauthError(400, 'invalid_grant', 'Refresh token was issued to a different client');
        }
        return issueTokens(refresh.cid, refresh.sc);
      }

      return oauthError(400, 'unsupported_grant_type', 'Use authorization_code or refresh_token');
    },

    verifyAccessToken(token) {
      return signer.verify<GrantPayload>(token, 'access') !== undefined;
    },
  };
}
