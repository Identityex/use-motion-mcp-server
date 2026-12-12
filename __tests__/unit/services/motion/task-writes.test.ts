// Runs the Motion service's task writes against a local stand-in for Motion's API,
// recording what each write sends.

import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import type { AddressInfo } from 'net';
import * as http from 'http';
import { createMotionService, type MotionService } from '../../../../src/services/motion-service';

interface SeenRequest {
  readonly method: string;
  readonly path: string;
  readonly body: Record<string, unknown>;
}

const seen: SeenRequest[] = [];

const projects: Record<string, { id: string; workspaceId: string }> = {
  'p-home': { id: 'p-home', workspaceId: 'w-home' },
  'p-studio': { id: 'p-studio', workspaceId: 'w-studio' },
};

function answer(method: string, path: string, body: Record<string, unknown>): { status: number; body: unknown } {
  const projectMatch = path.match(/^\/projects\/([^/]+)$/);
  if (method === 'GET' && projectMatch) {
    const project = projects[decodeURIComponent(projectMatch[1] ?? "")];
    return project ? { status: 200, body: project } : { status: 404, body: {} };
  }
  if (method === 'GET' && path === '/tasks/t-studio') {
    return { status: 200, body: { id: 't-studio', workspace: { id: 'w-studio' } } };
  }
  if (method === 'POST' && path === '/tasks') {
    return { status: 201, body: { id: 't-new', ...body } };
  }
  if (method === 'PATCH' && path.startsWith('/tasks/')) {
    return { status: 200, body: { id: path.split('/')[2], ...body } };
  }
  return { status: 404, body: {} };
}

let server: http.Server;
let service: MotionService;
let errorSpy: ReturnType<typeof jest.spyOn>;

beforeAll(async () => {
  errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', chunk => (raw += chunk));
    req.on('end', () => {
      const path = new URL(req.url ?? '/', 'http://motion.test').pathname;
      const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      seen.push({ method: req.method ?? 'GET', path, body });
      const reply = answer(req.method ?? 'GET', path, body);
      res.writeHead(reply.status, { 'content-type': 'application/json' }).end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  service = await createMotionService({
    apiKey: 'test-key',
    baseUrl: `http://127.0.0.1:${port}`,
    isTeamAccount: true,
  } as Parameters<typeof createMotionService>[0]);
});

afterAll(async () => {
  await service.waitForQueue();
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
  errorSpy.mockRestore();
});

describe('creating a task', () => {
  it("files the task in its project's workspace and leaves out the enrich flag", async () => {
    seen.length = 0;
    await service.createTask({ name: 'Write the launch post', projectId: 'p-studio', enrich: false } as never);
    const create = seen.find(r => r.method === 'POST' && r.path === '/tasks');
    expect(create?.body).toMatchObject({ name: 'Write the launch post', projectId: 'p-studio', workspaceId: 'w-studio' });
    expect(create?.body).not.toHaveProperty('enrich');
  });

  it('refuses a task with no project when no default workspace is set', async () => {
    await expect(service.createTask({ name: 'Loose task' } as never)).rejects.toThrow('workspace');
  });
});

describe('moving a task to a project', () => {
  it('moves it to the project\'s workspace first when they differ, then sets the project', async () => {
    seen.length = 0;
    await service.moveTask('t-studio', 'p-home');
    const writes = seen.filter(r => r.method === 'PATCH');
    expect(writes).toEqual([
      { method: 'PATCH', path: '/tasks/t-studio/move', body: { workspaceId: 'w-home' } },
      { method: 'PATCH', path: '/tasks/t-studio', body: { projectId: 'p-home' } },
    ]);
  });

  it('only sets the project when the task is already in that workspace', async () => {
    seen.length = 0;
    await service.moveTask('t-studio', 'p-studio');
    const writes = seen.filter(r => r.method === 'PATCH');
    expect(writes).toEqual([{ method: 'PATCH', path: '/tasks/t-studio', body: { projectId: 'p-studio' } }]);
  });
});
