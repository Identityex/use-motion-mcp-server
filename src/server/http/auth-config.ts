// Authentication settings for the HTTP transport, read from the environment.
//
// Two ways in, which can be enabled together:
//  - MCP_AUTH_TOKEN: a static bearer token, for clients that let you set a
//    header (Claude Code, MCP Inspector, curl).
//  - MCP_OAUTH_PASSWORD + MCP_OAUTH_SECRET: a built-in single-owner OAuth 2.1
//    server, for clients that only speak OAuth (Claude custom connectors on
//    claude.ai, Claude Desktop and mobile). The password is what you type on the
//    sign-in page; the secret signs the tokens.
//
// The HTTP server refuses to start without one of them unless
// MCP_ALLOW_UNAUTHENTICATED=true is set, because the server acts with your
// Motion API key.

export interface OAuthSettings {
  readonly password: string;
  readonly signingSecret: string;
  /** Hosts a dynamically registered client may redirect to. */
  readonly allowedRedirectHosts: readonly string[];
  readonly accessTokenTtlSeconds: number;
  readonly refreshTokenTtlSeconds: number;
}

export interface HttpAuthConfig {
  readonly staticToken?: string;
  readonly oauth?: OAuthSettings;
  readonly allowUnauthenticated: boolean;
  /** Public base URL, e.g. https://motion-mcp-abc123-uc.a.run.app. Derived from the request when unset. */
  readonly publicUrl?: string;
}

export const DEFAULT_REDIRECT_HOSTS = ['claude.ai', 'claude.com', 'localhost', '127.0.0.1'] as const;

const DEFAULT_ACCESS_TTL = 60 * 60; // 1 hour
const DEFAULT_REFRESH_TTL = 30 * 24 * 60 * 60; // 30 days

type Env = Readonly<Record<string, string | undefined>>;

const nonEmpty = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const positiveInt = (value: string | undefined, fallback: number, name: string): number => {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive number of seconds`);
  }
  return parsed;
};

export function loadHttpAuthConfig(env: Env = process.env): HttpAuthConfig {
  const staticToken = nonEmpty(env.MCP_AUTH_TOKEN);
  if (staticToken !== undefined && staticToken.length < 32) {
    throw new Error('MCP_AUTH_TOKEN must be at least 32 characters (try: openssl rand -hex 32)');
  }

  const password = nonEmpty(env.MCP_OAUTH_PASSWORD);
  const signingSecret = nonEmpty(env.MCP_OAUTH_SECRET);
  let oauth: OAuthSettings | undefined;

  if (password !== undefined || signingSecret !== undefined) {
    if (password === undefined || signingSecret === undefined) {
      throw new Error('MCP_OAUTH_PASSWORD and MCP_OAUTH_SECRET must be set together');
    }
    if (password.length < 12) {
      throw new Error('MCP_OAUTH_PASSWORD must be at least 12 characters');
    }
    if (signingSecret.length < 32) {
      throw new Error('MCP_OAUTH_SECRET must be at least 32 characters (try: openssl rand -hex 32)');
    }
    const hosts = nonEmpty(env.MCP_OAUTH_REDIRECT_HOSTS);
    oauth = {
      password,
      signingSecret,
      allowedRedirectHosts: hosts
        ? hosts.split(',').map(h => h.trim().toLowerCase()).filter(Boolean)
        : [...DEFAULT_REDIRECT_HOSTS],
      accessTokenTtlSeconds: positiveInt(env.MCP_OAUTH_ACCESS_TTL, DEFAULT_ACCESS_TTL, 'MCP_OAUTH_ACCESS_TTL'),
      refreshTokenTtlSeconds: positiveInt(env.MCP_OAUTH_REFRESH_TTL, DEFAULT_REFRESH_TTL, 'MCP_OAUTH_REFRESH_TTL'),
    };
  }

  const allowUnauthenticated = env.MCP_ALLOW_UNAUTHENTICATED === 'true';
  if (!staticToken && !oauth && !allowUnauthenticated) {
    throw new Error(
      'HTTP transport will not start unprotected: set MCP_AUTH_TOKEN and/or MCP_OAUTH_PASSWORD + MCP_OAUTH_SECRET. ' +
        'For local testing only, set MCP_ALLOW_UNAUTHENTICATED=true.',
    );
  }

  let publicUrl = nonEmpty(env.MCP_PUBLIC_URL);
  if (publicUrl !== undefined) {
    const parsed = new URL(publicUrl);
    if (parsed.protocol !== 'https:' && !isLoopbackHost(parsed.hostname)) {
      throw new Error('MCP_PUBLIC_URL must use https');
    }
    publicUrl = parsed.origin;
  }

  return {
    ...(staticToken !== undefined ? { staticToken } : {}),
    ...(oauth !== undefined ? { oauth } : {}),
    allowUnauthenticated: allowUnauthenticated && !staticToken && !oauth,
    ...(publicUrl !== undefined ? { publicUrl } : {}),
  };
}

export function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';
}
