// Checks the HTTP route Cloud Scheduler calls for the new task watch, and its settings.

import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { randomBytes } from 'crypto';
import type { AddressInfo } from 'net';
import * as http from 'http';
import { loadHttpAuthConfig } from '../../../src/server/http/auth-config';
import { startHttpServer } from '../../../src/server/http/http-server';
import { loadTaskWatchConfig } from '../../../src/server/http/task-watch-config';
import { createMcpServer } from '../../../src/server/mcp-server';
import type { Dependencies } from '../../../src/setup/dependencies';

const STATIC_TOKEN = 'static-token-'.padEnd(48, 'x');
const WATCH_SECRET = 'watch-secret-'.padEnd(48, 'y');
const ROUTINE_ID = 'trig_01ABCDEFGHJKLMNOPQRSTUVW';

let server: http.Server;
let base: string;
let checks = 0;
let errorSpy: ReturnType<typeof jest.spyOn>;

beforeAll(async () => {
  errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  server = await startHttpServer(
    {
      auth: loadHttpAuthConfig({ MCP_AUTH_TOKEN: STATIC_TOKEN }),
      createServer: () => createMcpServer({ controllers: {} } as unknown as Dependencies),
      taskWatch: {
        authorize: async token => token === WATCH_SECRET,
        runCheck: async () => {
          checks += 1;
          return { firstCheck: false, newTaskCount: 2, skippedOwnTaskCount: 1, checkedAt: '2026-12-13T20:00:00.000Z' };
        },
      },
    },
    0,
    '127.0.0.1'
  );
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()));
  errorSpy.mockRestore();
});

const callWatch = (token?: string, method = 'POST') =>
  fetch(`${base}/watch/new-tasks`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

describe('POST /watch/new-tasks', () => {
  it('runs a check when called with the watch secret', async () => {
    const before = checks;
    const response = await callWatch(WATCH_SECRET);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      firstCheck: false,
      newTaskCount: 2,
      skippedOwnTaskCount: 1,
      checkedAt: '2026-12-13T20:00:00.000Z',
    });
    expect(checks).toBe(before + 1);
  });

  it('refuses callers without the watch secret, including the MCP token', async () => {
    const before = checks;
    expect((await callWatch()).status).toBe(401);
    expect((await callWatch(STATIC_TOKEN)).status).toBe(401);
    expect(checks).toBe(before);
  });

  it('only answers POST', async () => {
    expect((await callWatch(WATCH_SECRET, 'GET')).status).toBe(405);
  });
});

describe('loadTaskWatchConfig', () => {
  const secret = randomBytes(32).toString('hex');

  it('is off when no caller is configured', () => {
    expect(loadTaskWatchConfig({})).toBeUndefined();
  });

  it('accepts the scheduler service account instead of a secret, with an audience from the public URL', () => {
    const config = loadTaskWatchConfig({
      MOTION_WATCH_INVOKER: '1234567890',
      MCP_PUBLIC_URL: 'https://motion-mcp-1.us-central1.run.app/',
      MOTION_WATCH_ROUTINE_ID: ROUTINE_ID,
      MOTION_WATCH_ROUTINE_TOKEN: 't',
    });
    expect(config?.secret).toBeUndefined();
    expect(config?.googleCaller).toEqual({
      invoker: '1234567890',
      audience: 'https://motion-mcp-1.us-central1.run.app/watch/new-tasks',
    });
  });

  it('needs an audience when only the scheduler service account is set', () => {
    expect(() =>
      loadTaskWatchConfig({ MOTION_WATCH_INVOKER: '1', MOTION_WATCH_ROUTINE_ID: ROUTINE_ID, MOTION_WATCH_ROUTINE_TOKEN: 't' })
    ).toThrow('MOTION_WATCH_AUDIENCE');
  });

  it('needs the routine id and token once the secret is set', () => {
    expect(() => loadTaskWatchConfig({ MOTION_WATCH_SECRET: secret })).toThrow('MOTION_WATCH_ROUTINE_ID');
  });

  it('refuses a short secret and a malformed routine id', () => {
    expect(() => loadTaskWatchConfig({ MOTION_WATCH_SECRET: 'short' })).toThrow('32 characters');
    expect(() =>
      loadTaskWatchConfig({ MOTION_WATCH_SECRET: secret, MOTION_WATCH_ROUTINE_ID: 'routine_1', MOTION_WATCH_ROUTINE_TOKEN: 't' })
    ).toThrow('trig_');
  });

  it('keeps state in Cloud Storage when a bucket is named, otherwise in a file', () => {
    const env = { MOTION_WATCH_SECRET: secret, MOTION_WATCH_ROUTINE_ID: ROUTINE_ID, MOTION_WATCH_ROUTINE_TOKEN: 't' };
    expect(loadTaskWatchConfig({ ...env, MOTION_WATCH_STATE_BUCKET: 'motion-watch' })?.state).toEqual({
      kind: 'cloud-storage',
      bucket: 'motion-watch',
      objectName: 'task-watch/state.json',
    });
    expect(loadTaskWatchConfig(env)?.state).toEqual({ kind: 'file', path: '.claude/motion/task-watch-state.json' });
  });

  it('records tasks Claude creates beside the watermark', () => {
    const env = { MOTION_WATCH_SECRET: secret, MOTION_WATCH_ROUTINE_ID: ROUTINE_ID, MOTION_WATCH_ROUTINE_TOKEN: 't' };
    expect(loadTaskWatchConfig({ ...env, MOTION_WATCH_STATE_BUCKET: 'motion-watch' })?.ownTasks).toEqual({
      kind: 'cloud-storage',
      bucket: 'motion-watch',
      prefix: 'task-watch/claude-created/',
    });
    expect(loadTaskWatchConfig(env)?.ownTasks).toEqual({ kind: 'file', path: '.claude/motion/task-watch-own-tasks.json' });
  });
});
