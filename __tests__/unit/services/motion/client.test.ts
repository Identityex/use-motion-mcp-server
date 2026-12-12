// Runs the Motion client against a local stand-in for Motion's API, answering
// in the wrapped, cursor-paged shape that Motion's list endpoints use.

import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import type { AddressInfo } from 'net';
import * as http from 'http';
import { createMotionClient, type MotionClient } from '../../../../src/services/motion/client';

const requests: string[] = [];

function answer(url: URL): { status: number; body: unknown } {
  const workspaceId = url.searchParams.get('workspaceId');
  const cursor = url.searchParams.get('cursor');
  switch (url.pathname) {
    case '/workspaces':
      return cursor === 'w-page-2'
        ? { status: 200, body: { workspaces: [{ id: 'w2', name: 'Studio' }], meta: { pageSize: 1 } } }
        : { status: 200, body: { workspaces: [{ id: 'w1', name: 'Personal' }], meta: { nextCursor: 'w-page-2', pageSize: 1 } } };
    case '/projects':
      if (!workspaceId) return { status: 400, body: { message: 'workspaceId is required' } };
      return { status: 200, body: { projects: [{ id: `p-${workspaceId}`, workspaceId }], meta: { pageSize: 1 } } };
    case '/tasks':
      return { status: 200, body: { tasks: [{ id: 't1' }], meta: { pageSize: 1 } } };
    case '/users':
      return { status: 200, body: { users: [{ id: 'u1', email: 'a@example.com' }], meta: { pageSize: 1 } } };
    case '/users/me':
      return { status: 200, body: { id: 'me', email: 'me@example.com' } };
    default:
      return { status: 404, body: {} };
  }
}

let server: http.Server;
let client: MotionClient;
let errorSpy: ReturnType<typeof jest.spyOn>;

beforeAll(async () => {
  errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://motion.test');
    requests.push(`${url.pathname}${url.search}`);
    const { status, body } = answer(url);
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  client = await createMotionClient({
    apiKey: 'test-key',
    baseUrl: `http://127.0.0.1:${port}`,
    isTeamAccount: true,
  });
});

afterAll(async () => {
  await client.waitForQueue();
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
  errorSpy.mockRestore();
});

describe('Motion client list calls', () => {
  it('unwraps workspaces and follows their cursor', async () => {
    const workspaces = await client.getWorkspaces();
    expect(workspaces.map(w => w.id)).toEqual(['w1', 'w2']);
  });

  it('lists projects of one workspace', async () => {
    const projects = await client.getProjects('w1');
    expect(projects.map(p => p.id)).toEqual(['p-w1']);
  });

  it('lists projects of every workspace when none is given', async () => {
    requests.length = 0;
    const projects = await client.getProjects();
    expect(projects.map(p => p.id)).toEqual(['p-w1', 'p-w2']);
    expect(requests.filter(r => r.startsWith('/projects')).every(r => r.includes('workspaceId='))).toBe(true);
  });

  it('unwraps tasks and users, and reads the current user', async () => {
    expect((await client.getTasks('w1')).map(t => t.id)).toEqual(['t1']);
    expect((await client.getUsers()).map(u => u.id)).toEqual(['u1']);
    expect((await client.getCurrentUser()).id).toBe('me');
  });
});

describe('Motion client task filters', () => {
  it('asks Motion for tasks in every status, not just the default one', async () => {
    requests.length = 0;
    await client.getTasks(undefined, 'p1', { includeAllStatuses: true, assigneeId: 'u1' });
    const taskRequest = requests.find(r => r.startsWith('/tasks')) ?? '';
    expect(taskRequest).toContain('projectId=p1');
    expect(taskRequest).toContain('includeAllStatuses=true');
    expect(taskRequest).toContain('assigneeId=u1');
    expect(taskRequest).not.toContain('workspaceId=');
  });
});
