// Runs the Motion API module against a local stand-in for Motion, checking the
// paths, bodies and retries each endpoint uses.

import { afterAll, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { AddressInfo } from 'net';
import * as http from 'http';
import { createMotionClient, type MotionClient } from '../../../../src/services/motion/client';
import { createMotionApi, type MotionApi } from '../../../../src/services/motion/api/motion-api';

interface Seen {
  readonly method: string;
  readonly path: string;
  readonly query: Record<string, string>;
  readonly body: unknown;
}

const seen: Seen[] = [];
let answers: Array<(request: Seen) => { status: number; body: unknown } | undefined> = [];

function reply(request: Seen): { status: number; body: unknown } {
  for (const answer of answers) {
    const result = answer(request);
    if (result) return result;
  }
  return { status: 404, body: { message: 'not found' } };
}

let server: http.Server;
let client: MotionClient;
let api: MotionApi;
let logSpies: Array<ReturnType<typeof jest.spyOn>>;

beforeAll(async () => {
  logSpies = [jest.spyOn(console, 'error').mockImplementation(() => {}), jest.spyOn(console, 'warn').mockImplementation(() => {})];
  server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', chunk => (raw += chunk));
    req.on('end', () => {
      const url = new URL(req.url ?? '/', 'http://motion.test');
      const request: Seen = {
        method: req.method ?? 'GET',
        path: url.pathname,
        query: Object.fromEntries(url.searchParams),
        body: raw ? JSON.parse(raw) : undefined,
      };
      seen.push(request);
      const { status, body } = reply(request);
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  client = await createMotionClient({ apiKey: 'k', baseUrl: `http://127.0.0.1:${port}/v1`, isTeamAccount: true });
  api = createMotionApi(client);
});

beforeEach(() => {
  seen.length = 0;
  answers = [];
});

afterAll(async () => {
  await client.waitForQueue();
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
  logSpies.forEach(spy => spy.mockRestore());
});

describe('Motion API paths', () => {
  it('reads a listed workspace\'s taskStatuses and label names into the task workspace shape', async () => {
    answers.push(r =>
      r.path === '/v1/workspaces'
        ? {
            status: 200,
            body: {
              workspaces: [
                {
                  id: 'w1',
                  name: 'WorkStable',
                  teamId: 't1',
                  type: 'TEAM',
                  labels: ['Chore'],
                  taskStatuses: [
                    { name: 'Todo', isDefaultStatus: true, isResolvedStatus: false },
                    { name: 'Completed', isDefaultStatus: false, isResolvedStatus: true },
                  ],
                },
              ],
              meta: {},
            },
          }
        : undefined
    );
    const [workspace] = await api.workspaces.list();
    expect(workspace).toEqual({
      id: 'w1',
      name: 'WorkStable',
      teamId: 't1',
      type: 'TEAM',
      labels: [{ name: 'Chore' }],
      statuses: [
        { name: 'Todo', isDefaultStatus: true, isResolvedStatus: false },
        { name: 'Completed', isDefaultStatus: false, isResolvedStatus: true },
      ],
    });
  });

  it('reads custom fields from the beta API beside /v1', async () => {
    answers.push(r => (r.path === '/beta/workspaces/w1/custom-fields' ? { status: 200, body: [{ id: 'f1', field: 'text' }] } : undefined));
    expect(await api.customFields.list('w1')).toEqual([{ id: 'f1', field: 'text' }]);
  });

  it('sets a task custom field value with the instance id and typed value', async () => {
    answers.push(r => (r.method === 'POST' && r.path === '/beta/custom-field-values/task/t1' ? { status: 200, body: { type: 'text', value: 'hi' } } : undefined));
    await api.customFields.setValue('task', 't1', { customFieldInstanceId: 'f1', value: { type: 'text', value: 'hi' } });
    expect(seen[0]?.body).toEqual({ customFieldInstanceId: 'f1', value: { type: 'text', value: 'hi' } });
  });

  it('reads recurring tasks from the "tasks" key and follows the cursor', async () => {
    answers.push(r =>
      r.path === '/v1/recurring-tasks'
        ? r.query.cursor
          ? { status: 200, body: { tasks: [{ id: 'r2' }], meta: { pageSize: 1 } } }
          : { status: 200, body: { tasks: [{ id: 'r1' }], meta: { nextCursor: 'next', pageSize: 1 } } }
        : undefined
    );
    const series = await api.recurringTasks.list('w1');
    expect(series.map(item => item.id)).toEqual(['r1', 'r2']);
    expect(seen.every(r => r.query.workspaceId === 'w1')).toBe(true);
  });

  it('accepts statuses as flat items or wrapped in "status"', async () => {
    answers.push(r =>
      r.path === '/v1/statuses'
        ? { status: 200, body: [{ status: { name: 'Todo', isDefaultStatus: true, isResolvedStatus: false } }, { name: 'Done', isDefaultStatus: false, isResolvedStatus: true }] }
        : undefined
    );
    expect((await api.statuses.list()).map(status => status.name)).toEqual(['Todo', 'Done']);
  });

  it('moves a task to another workspace through /move with the workspace id', async () => {
    answers.push(r => (r.method === 'PATCH' && r.path === '/v1/tasks/t1/move' ? { status: 200, body: { id: 't1' } } : undefined));
    await api.tasks.moveToWorkspace('t1', 'w2');
    expect(seen[0]?.body).toEqual({ workspaceId: 'w2' });
  });

  it('asks for every status when listing tasks', async () => {
    answers.push(r => (r.path === '/v1/tasks' ? { status: 200, body: { tasks: [], meta: { pageSize: 0 } } } : undefined));
    await api.tasks.list({ projectId: 'p1', includeAllStatuses: true });
    expect(seen[0]?.query).toEqual({ projectId: 'p1', includeAllStatuses: 'true' });
  });
});

describe('retries', () => {
  it('does not resend a write Motion refused, and passes on Motion’s message', async () => {
    answers.push(r => (r.method === 'POST' && r.path === '/v1/tasks' ? { status: 400, body: { message: ['workspaceId must be a string'] } } : undefined));
    await expect(api.tasks.create({ name: 'X', workspaceId: '' })).rejects.toThrow('Motion answered 400: workspaceId must be a string');
    expect(seen.filter(r => r.method === 'POST')).toHaveLength(1);
  });

  it('retries a write that hit the rate limit', async () => {
    let calls = 0;
    answers.push(r => {
      if (r.method !== 'POST' || r.path !== '/v1/comments') return undefined;
      calls += 1;
      return calls === 1 ? { status: 429, body: { message: 'slow down' } } : { status: 200, body: { id: 'c1' } };
    });
    expect(await api.comments.create('t1', 'Looks good')).toEqual({ id: 'c1' });
    expect(calls).toBe(2);
  }, 20000);
});
