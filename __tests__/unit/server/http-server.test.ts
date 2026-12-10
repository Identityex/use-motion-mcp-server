// End-to-end tests for the HTTP transport: auth, OAuth flow and MCP over Streamable HTTP.

import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { createHash, randomBytes } from 'crypto';
import type { AddressInfo } from 'net';
import * as http from 'http';
import { loadHttpAuthConfig } from '../../../src/server/http/auth-config';
import { startHttpServer } from '../../../src/server/http/http-server';
import { createMcpServer } from '../../../src/server/mcp-server';
import type { Dependencies } from '../../../src/setup/dependencies';

const STATIC_TOKEN = 'static-token-'.padEnd(48, 'x');
const PASSWORD = 'correct horse battery';
const REDIRECT = 'https://claude.ai/api/mcp/auth_callback';

// Every controller method answers "ok", so tool dispatch can be checked without Motion.
const okController = new Proxy({}, { get: () => async () => ({ content: [{ type: 'text', text: 'ok' }] }) });
const fakeDependencies = {
  controllers: new Proxy({}, { get: () => okController }),
} as unknown as Dependencies;

let server: http.Server;
let base: string;
let errorSpy: ReturnType<typeof jest.spyOn>;

beforeAll(async () => {
  errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  const auth = loadHttpAuthConfig({
    MCP_AUTH_TOKEN: STATIC_TOKEN,
    MCP_OAUTH_PASSWORD: PASSWORD,
    MCP_OAUTH_SECRET: randomBytes(32).toString('hex'),
  });
  server = await startHttpServer({ auth, createServer: () => createMcpServer(fakeDependencies) }, 0, '127.0.0.1');
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()));
  errorSpy.mockRestore();
});

const rpc = (id: number, method: string, params: Record<string, unknown> = {}) => ({ jsonrpc: '2.0', id, method, params });

const mcpPost = (body: unknown, token?: string, path = '/mcp') =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });

const pkce = () => {
  const verifier = randomBytes(48).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
};

async function registerClient(redirectUris: string[] = [REDIRECT]) {
  return fetch(`${base}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ redirect_uris: redirectUris, client_name: 'Claude' }),
  });
}

async function authorize(clientId: string, challenge: string, password: string) {
  return fetch(`${base}/authorize`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: REDIRECT,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state: 'xyz',
      password,
    }).toString(),
  });
}

const tokenRequest = (params: Record<string, string>) =>
  fetch(`${base}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
  });

describe('HTTP transport', () => {
  it('serves a health check without auth', async () => {
    const res = await fetch(`${base}/healthz`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('rejects MCP calls without a token and points to the OAuth metadata', async () => {
    const res = await mcpPost(rpc(1, 'tools/list'));
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain(
      `resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"`,
    );
  });

  it('rejects a wrong token', async () => {
    const res = await mcpPost(rpc(1, 'tools/list'), 'nope');
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toContain('error="invalid_token"');
  });

  it('answers MCP calls with the static token, also on the legacy / path', async () => {
    for (const path of ['/mcp', '/']) {
      const res = await mcpPost(rpc(1, 'tools/list'), STATIC_TOKEN, path);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { result: { tools: { name: string }[] } };
      expect(body.result.tools.map(t => t.name)).toContain('motion_task_list');
    }
  });

  it('dispatches every listed tool to a handler, with names Claude accepts', async () => {
    const list = await mcpPost(rpc(1, 'tools/list'), STATIC_TOKEN);
    const { tools } = ((await list.json()) as { result: { tools: { name: string }[] } }).result;
    expect(tools.length).toBeGreaterThan(20);
    for (const { name } of tools) {
      expect(name).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
      const res = await mcpPost(rpc(2, 'tools/call', { name, arguments: {} }), STATIC_TOKEN);
      const body = (await res.json()) as { error?: { message: string } };
      // Missing required arguments may fail validation, but the tool itself must be known.
      expect(body.error?.message ?? '').not.toMatch(/Unknown tool|No validation schema/);
    }
  });

  it('handles initialize and concurrent requests independently', async () => {
    const init = await mcpPost(
      rpc(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } }),
      STATIC_TOKEN,
    );
    expect(((await init.json()) as { result: { serverInfo: { name: string } } }).result.serverInfo.name).toBe(
      'motion-mcp-server',
    );
    const results = await Promise.all([1, 1, 1, 1].map(id => mcpPost(rpc(id, 'tools/list'), STATIC_TOKEN)));
    for (const res of results) {
      expect(res.status).toBe(200);
      expect(((await res.json()) as { id: number }).id).toBe(1);
    }
  });

  it('refuses GET on the MCP endpoint in stateless mode', async () => {
    const res = await fetch(`${base}/mcp`, { headers: { Authorization: `Bearer ${STATIC_TOKEN}` } });
    expect(res.status).toBe(405);
  });

  it('rejects oversized bodies', async () => {
    const res = await mcpPost({ junk: 'x'.repeat(2 * 1024 * 1024) }, STATIC_TOKEN);
    expect(res.status).toBe(413);
  });
});

describe('OAuth', () => {
  it('publishes metadata', async () => {
    const prm = (await (await fetch(`${base}/.well-known/oauth-protected-resource/mcp`)).json()) as Record<string, unknown>;
    expect(prm.resource).toBe(`${base}/mcp`);
    expect(prm.authorization_servers).toEqual([base]);

    const as = (await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json()) as Record<string, unknown>;
    expect(as.issuer).toBe(base);
    expect(as.code_challenge_methods_supported).toEqual(['S256']);
    expect(as.registration_endpoint).toBe(`${base}/register`);
  });

  it('only registers allowed redirect hosts', async () => {
    expect((await registerClient(['https://evil.example/cb'])).status).toBe(400);
    expect((await registerClient(['http://claude.ai/cb'])).status).toBe(400);
    expect((await registerClient(['http://localhost:33418/callback'])).status).toBe(201);
  });

  it('runs the full authorization code flow with PKCE and refresh', async () => {
    const registered = (await (await registerClient()).json()) as { client_id: string };
    const { verifier, challenge } = pkce();

    const page = await fetch(
      `${base}/authorize?${new URLSearchParams({
        response_type: 'code',
        client_id: registered.client_id,
        redirect_uri: REDIRECT,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        state: 'xyz',
      })}`,
    );
    expect(page.status).toBe(200);
    expect(page.headers.get('x-frame-options')).toBe('DENY');
    expect(await page.text()).toContain('Server password');

    const wrong = await authorize(registered.client_id, challenge, 'wrong password');
    expect(wrong.status).toBe(401);

    const ok = await authorize(registered.client_id, challenge, PASSWORD);
    expect(ok.status).toBe(302);
    const location = new URL(ok.headers.get('location') ?? '');
    expect(`${location.origin}${location.pathname}`).toBe(REDIRECT);
    expect(location.searchParams.get('state')).toBe('xyz');
    const code = location.searchParams.get('code') ?? '';

    const badVerifier = await tokenRequest({
      grant_type: 'authorization_code',
      code,
      client_id: registered.client_id,
      redirect_uri: REDIRECT,
      code_verifier: pkce().verifier,
    });
    expect(badVerifier.status).toBe(400);

    const tokenRes = await tokenRequest({
      grant_type: 'authorization_code',
      code,
      client_id: registered.client_id,
      redirect_uri: REDIRECT,
      code_verifier: verifier,
    });
    expect(tokenRes.status).toBe(200);
    const tokens = (await tokenRes.json()) as { access_token: string; refresh_token: string; token_type: string };
    expect(tokens.token_type).toBe('Bearer');

    const reused = await tokenRequest({
      grant_type: 'authorization_code',
      code,
      client_id: registered.client_id,
      redirect_uri: REDIRECT,
      code_verifier: verifier,
    });
    expect(reused.status).toBe(400);

    expect((await mcpPost(rpc(1, 'tools/list'), tokens.access_token)).status).toBe(200);
    // A refresh token is not an access token.
    expect((await mcpPost(rpc(1, 'tools/list'), tokens.refresh_token)).status).toBe(401);

    const refreshed = await tokenRequest({
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      client_id: registered.client_id,
    });
    expect(refreshed.status).toBe(200);
    const next = (await refreshed.json()) as { access_token: string };
    expect((await mcpPost(rpc(1, 'tools/list'), next.access_token)).status).toBe(200);
  });

  it('does not redirect to an unregistered address', async () => {
    const registered = (await (await registerClient()).json()) as { client_id: string };
    const res = await fetch(
      `${base}/authorize?${new URLSearchParams({
        response_type: 'code',
        client_id: registered.client_id,
        redirect_uri: 'https://claude.ai/somewhere-else',
        code_challenge: pkce().challenge,
        code_challenge_method: 'S256',
      })}`,
      { redirect: 'manual' },
    );
    expect(res.status).toBe(400);
  });

  it('requires PKCE', async () => {
    const registered = (await (await registerClient()).json()) as { client_id: string };
    const res = await fetch(
      `${base}/authorize?${new URLSearchParams({ response_type: 'code', client_id: registered.client_id, redirect_uri: REDIRECT })}`,
      { redirect: 'manual' },
    );
    expect(res.status).toBe(302);
    expect(new URL(res.headers.get('location') ?? '').searchParams.get('error')).toBe('invalid_request');
  });
});
