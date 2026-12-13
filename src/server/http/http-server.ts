// HTTP transport for the Motion MCP server (MCP Streamable HTTP, stateless).
//
// Routes:
//   POST /mcp (and POST / for older configs)  MCP JSON-RPC, requires a bearer token
//   GET  /healthz                             liveness probe, no auth
//   POST /watch/new-tasks                     new task check, for Cloud Scheduler (only when the watch is on)
//   GET  /.well-known/oauth-protected-resource[/mcp]
//   GET  /.well-known/oauth-authorization-server
//   POST /register, GET|POST /authorize, POST /token   (only when OAuth is enabled)
//
// Each MCP request gets its own Server and transport, as the SDK recommends for
// stateless mode: one shared transport would mix up JSON-RPC ids when two
// clients talk to the server at once.

import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import * as http from 'http';
import { logger } from '../../services/utils/logger.js';
import { HttpAuthConfig } from './auth-config.js';
import { createOAuthProvider, OAuthProvider, OAuthResponse } from './oauth.js';
import type { NewTaskWatchResult } from '../../app/task-watch/new-task-watch.js';
import { TASK_WATCH_PATH } from './task-watch-config.js';
import { safeEqual } from './token-signer.js';

export interface HttpServerOptions {
  readonly auth: HttpAuthConfig;
  /** Builds a fresh MCP server for one request. */
  readonly createServer: () => Server;
  readonly maxBodyBytes?: number;
  /** The new task watch, when MOTION_WATCH_SECRET is set. */
  readonly taskWatch?: TaskWatchRoute;
}

export interface TaskWatchRoute {
  /** True when the caller's bearer token may run a check. Separate from the MCP tokens. */
  readonly authorize: (bearerToken: string) => Promise<boolean>;
  readonly runCheck: () => Promise<NewTaskWatchResult>;
}

export type RequestHandler = (req: http.IncomingMessage, res: http.ServerResponse) => Promise<void>;

const DEFAULT_MAX_BODY_BYTES = 1024 * 1024;
const MCP_PATHS = new Set(['/mcp', '/']);

class BodyTooLargeError extends Error {}

const CORS_HEADERS: Readonly<Record<string, string>> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id',
};

const HTML_HEADERS: Readonly<Record<string, string>> = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
};

function sendJson(res: http.ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

function sendJsonRpcError(res: http.ServerResponse, status: number, code: number, message: string): void {
  sendJson(res, status, { jsonrpc: '2.0', error: { code, message }, id: null });
}

function sendOAuth(res: http.ServerResponse, response: OAuthResponse): void {
  const headers = { ...(response.headers ?? {}) };
  if (response.redirect) {
    res.writeHead(response.status, { ...headers, Location: response.redirect, 'Cache-Control': 'no-store' });
    res.end();
  } else if (response.html !== undefined) {
    res.writeHead(response.status, { ...HTML_HEADERS, ...headers });
    res.end(response.html);
  } else {
    sendJson(res, response.status, response.json ?? {}, headers);
  }
}

async function readBody(req: http.IncomingMessage, limit: number): Promise<Buffer> {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > limit) throw new BodyTooLargeError();
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > limit) throw new BodyTooLargeError();
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

/** Reads a form-encoded or JSON body into URLSearchParams. */
function parseForm(req: http.IncomingMessage, body: Buffer): URLSearchParams {
  const type = (req.headers['content-type'] ?? '').toLowerCase();
  const text = body.toString('utf8');
  if (type.includes('application/json')) {
    const parsed: unknown = text ? JSON.parse(text) : {};
    const params = new URLSearchParams();
    if (parsed && typeof parsed === 'object') {
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof value === 'string') params.set(key, value);
      }
    }
    return params;
  }
  return new URLSearchParams(text);
}

function firstHeader(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.split(',')[0]?.trim() || undefined;
}

/** Public origin of this server, from MCP_PUBLIC_URL or the request (Cloud Run sets Host and X-Forwarded-Proto). */
function baseUrlFor(req: http.IncomingMessage, auth: HttpAuthConfig): string {
  if (auth.publicUrl) return auth.publicUrl;
  const proto = firstHeader(req.headers['x-forwarded-proto']) === 'https' ? 'https' : 'http';
  const host = req.headers.host ?? 'localhost';
  if (!/^[A-Za-z0-9.\-:[\]]+$/.test(host)) return `${proto}://localhost`;
  return `${proto}://${host}`;
}

function clientIp(req: http.IncomingMessage): string {
  return firstHeader(req.headers['x-forwarded-for']) ?? req.socket.remoteAddress ?? 'unknown';
}

export function createHttpRequestHandler(options: HttpServerOptions): RequestHandler {
  const { auth, createServer } = options;
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  const oauth: OAuthProvider | undefined = auth.oauth ? createOAuthProvider(auth.oauth) : undefined;

  const isAuthorized = (req: http.IncomingMessage): { ok: boolean; hadToken: boolean } => {
    if (auth.allowUnauthenticated) return { ok: true, hadToken: false };
    const match = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.authorization ?? '');
    const token = match?.[1];
    if (!token) return { ok: false, hadToken: false };
    if (auth.staticToken && safeEqual(token, auth.staticToken)) return { ok: true, hadToken: true };
    if (oauth && oauth.verifyAccessToken(token)) return { ok: true, hadToken: true };
    return { ok: false, hadToken: true };
  };

  const challenge = (req: http.IncomingMessage, pathname: string, hadToken: boolean): string => {
    const parts = ['Bearer realm="motion-mcp"'];
    if (oauth) {
      const suffix = pathname === '/mcp' ? '/mcp' : '';
      parts.push(`resource_metadata="${baseUrlFor(req, auth)}/.well-known/oauth-protected-resource${suffix}"`);
    }
    if (hadToken) parts.push('error="invalid_token"');
    return parts.join(', ');
  };

  const handleMcp = async (req: http.IncomingMessage, res: http.ServerResponse, pathname: string) => {
    const { ok, hadToken } = isAuthorized(req);
    if (!ok) {
      res.writeHead(401, { 'Content-Type': 'application/json', 'WWW-Authenticate': challenge(req, pathname, hadToken) });
      res.end(JSON.stringify({ error: hadToken ? 'invalid_token' : 'unauthorized' }));
      return;
    }

    if (req.method !== 'POST') {
      // Stateless mode: no standalone SSE stream (GET) and no sessions to end (DELETE).
      res.setHeader('Allow', 'POST');
      sendJsonRpcError(res, 405, -32000, 'Method not allowed.');
      return;
    }

    const body = await readBody(req, maxBodyBytes);
    let parsed: unknown;
    try {
      parsed = JSON.parse(body.toString('utf8'));
    } catch {
      sendJsonRpcError(res, 400, -32700, 'Parse error');
      return;
    }

    const server = createServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, parsed);
  };

  // One check at a time per instance: a slow Motion response must not let the
  // next scheduled call read the same watermark and report the same tasks twice.
  let checkInProgress = false;

  const handleTaskWatch = async (req: http.IncomingMessage, res: http.ServerResponse, watch: TaskWatchRoute) => {
    const match = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.authorization ?? '');
    if (!match?.[1] || !(await watch.authorize(match[1]))) {
      sendJson(res, 401, { error: 'unauthorized' });
      return;
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      sendJson(res, 405, { error: 'method_not_allowed' });
      return;
    }
    if (checkInProgress) {
      sendJson(res, 409, { error: 'check_in_progress' });
      return;
    }
    checkInProgress = true;
    try {
      const result = await watch.runCheck();
      logger.info('New task check finished', { ...result });
      sendJson(res, 200, result);
    } finally {
      checkInProgress = false;
    }
  };

  const handleOAuth = async (
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    provider: OAuthProvider,
  ): Promise<boolean> => {
    const base = baseUrlFor(req, auth);
    const { pathname } = url;

    if (req.method === 'GET' && pathname === '/.well-known/oauth-authorization-server') {
      sendJson(res, 200, provider.authorizationServerMetadata(base));
      return true;
    }
    if (req.method === 'GET' && pathname.startsWith('/.well-known/oauth-protected-resource')) {
      const resourcePath = pathname.slice('/.well-known/oauth-protected-resource'.length);
      if (resourcePath !== '' && resourcePath !== '/mcp') return false;
      sendJson(res, 200, provider.protectedResourceMetadata(base, resourcePath || '/'));
      return true;
    }
    if (req.method === 'POST' && pathname === '/register') {
      const body = await readBody(req, maxBodyBytes);
      let parsed: unknown;
      try {
        parsed = JSON.parse(body.toString('utf8'));
      } catch {
        sendJson(res, 400, { error: 'invalid_client_metadata', error_description: 'Body must be JSON' });
        return true;
      }
      sendOAuth(res, provider.register(parsed));
      return true;
    }
    if (pathname === '/authorize' && req.method === 'GET') {
      sendOAuth(res, provider.authorizePage(url.searchParams));
      return true;
    }
    if (pathname === '/authorize' && req.method === 'POST') {
      const form = parseForm(req, await readBody(req, maxBodyBytes));
      sendOAuth(res, provider.authorizeSubmit(form, clientIp(req), base));
      return true;
    }
    if (pathname === '/token' && req.method === 'POST') {
      let form: URLSearchParams;
      try {
        form = parseForm(req, await readBody(req, maxBodyBytes));
      } catch (error) {
        if (error instanceof BodyTooLargeError) throw error;
        sendJson(res, 400, { error: 'invalid_request', error_description: 'Body could not be read' });
        return true;
      }
      sendOAuth(res, provider.token(form));
      return true;
    }
    return false;
  };

  return async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const { pathname } = url;

    for (const [key, value] of Object.entries(CORS_HEADERS)) res.setHeader(key, value);

    if (pathname === '/healthz') {
      sendJson(res, 200, { status: 'ok' });
      return;
    }
    // Only the method and path are logged: query strings can carry OAuth codes.
    logger.info('HTTP request', { method: req.method, path: pathname });

    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }
      if (MCP_PATHS.has(pathname)) {
        await handleMcp(req, res, pathname);
        return;
      }
      if (options.taskWatch && pathname === TASK_WATCH_PATH) {
        await handleTaskWatch(req, res, options.taskWatch);
        return;
      }
      if (oauth && (await handleOAuth(req, res, url, oauth))) return;
      sendJson(res, 404, { error: 'not_found' });
    } catch (error) {
      if (res.headersSent) {
        res.end();
        return;
      }
      if (error instanceof BodyTooLargeError) {
        sendJson(res, 413, { error: 'payload_too_large' });
        return;
      }
      logger.error('Error handling HTTP request', {
        error: error instanceof Error ? error.message : String(error),
        method: req.method,
        path: pathname,
      });
      sendJsonRpcError(res, 500, -32603, 'Internal server error');
    }
  };
}

export function startHttpServer(options: HttpServerOptions, port: number, host: string): Promise<http.Server> {
  const handler = createHttpRequestHandler(options);
  const server = http.createServer((req, res) => {
    void handler(req, res);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve(server);
    });
  });
}
