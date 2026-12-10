import { describe, expect, it } from '@jest/globals';
import { loadHttpAuthConfig } from '../../../src/server/http/auth-config';

const TOKEN = 't'.repeat(40);
const SECRET = 's'.repeat(40);

describe('loadHttpAuthConfig', () => {
  it('refuses to run without authentication', () => {
    expect(() => loadHttpAuthConfig({})).toThrow(/will not start unprotected/);
  });

  it('allows an explicit opt-out for local testing', () => {
    expect(loadHttpAuthConfig({ MCP_ALLOW_UNAUTHENTICATED: 'true' }).allowUnauthenticated).toBe(true);
  });

  it('ignores the opt-out when auth is configured', () => {
    const config = loadHttpAuthConfig({ MCP_ALLOW_UNAUTHENTICATED: 'true', MCP_AUTH_TOKEN: TOKEN });
    expect(config.allowUnauthenticated).toBe(false);
    expect(config.staticToken).toBe(TOKEN);
  });

  it('requires strong values', () => {
    expect(() => loadHttpAuthConfig({ MCP_AUTH_TOKEN: 'short' })).toThrow(/32/);
    expect(() => loadHttpAuthConfig({ MCP_OAUTH_PASSWORD: 'long enough pass' })).toThrow(/together/);
    expect(() => loadHttpAuthConfig({ MCP_OAUTH_PASSWORD: 'short', MCP_OAUTH_SECRET: SECRET })).toThrow(/12/);
    expect(() => loadHttpAuthConfig({ MCP_OAUTH_PASSWORD: 'long enough pass', MCP_OAUTH_SECRET: 'short' })).toThrow(/32/);
  });

  it('reads OAuth settings with defaults', () => {
    const config = loadHttpAuthConfig({ MCP_OAUTH_PASSWORD: 'long enough pass', MCP_OAUTH_SECRET: SECRET });
    expect(config.oauth?.allowedRedirectHosts).toEqual(['claude.ai', 'claude.com', 'localhost', '127.0.0.1']);
    expect(config.oauth?.accessTokenTtlSeconds).toBe(3600);
  });

  it('normalises MCP_PUBLIC_URL and requires https', () => {
    expect(loadHttpAuthConfig({ MCP_AUTH_TOKEN: TOKEN, MCP_PUBLIC_URL: 'https://x.run.app/' }).publicUrl).toBe('https://x.run.app');
    expect(() => loadHttpAuthConfig({ MCP_AUTH_TOKEN: TOKEN, MCP_PUBLIC_URL: 'http://x.run.app' })).toThrow(/https/);
  });
});
