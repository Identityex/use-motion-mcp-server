// Checks how tasks Claude creates are recorded, so the new task watch can skip them.

import { describe, expect, it } from '@jest/globals';
import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import type { MotionClient, MotionRequest } from '../../../../src/services/motion/client';
import {
  createCloudStorageOwnTaskLedger,
  createFileOwnTaskLedger,
  reportingCreatedTasks,
} from '../../../../src/services/task-watch/own-task-ledger';

describe('reportingCreatedTasks', () => {
  const fakeClient = () =>
    ({
      createTask: async () => ({ id: 'from-createTask' }),
      send: async (request: MotionRequest) => (request.method === 'POST' ? { id: 'from-send' } : { tasks: [] }),
      getTasks: async () => [],
    }) as unknown as MotionClient;

  it('reports tasks created either way', async () => {
    const reported: string[] = [];
    const client = reportingCreatedTasks(fakeClient(), async id => {
      reported.push(id);
    });
    await client.createTask({ name: 'a' } as never);
    await client.send({ method: 'POST', path: '/tasks', body: { name: 'b' }, label: 'create task' });
    expect(reported).toEqual(['from-createTask', 'from-send']);
  });

  it('ignores other requests', async () => {
    const reported: string[] = [];
    const client = reportingCreatedTasks(fakeClient(), async id => {
      reported.push(id);
    });
    await client.send({ method: 'POST', path: '/projects', body: {}, label: 'create project' });
    await client.send({ method: 'GET', path: '/tasks', label: 'list tasks' });
    expect(reported).toEqual([]);
  });

  it('never fails the create when recording fails', async () => {
    const failures: unknown[] = [];
    const client = reportingCreatedTasks(
      fakeClient(),
      async () => {
        throw new Error('bucket down');
      },
      error => failures.push(error)
    );
    await expect(client.createTask({ name: 'a' } as never)).resolves.toEqual({ id: 'from-createTask' });
    expect(failures).toHaveLength(1);
  });
});

describe('createFileOwnTaskLedger', () => {
  it('remembers, recalls and forgets task ids', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'own-tasks-'));
    try {
      const ledger = createFileOwnTaskLedger(join(dir, 'nested', 'own.json'));
      expect((await ledger.recall()).size).toBe(0);
      await ledger.remember('a');
      await ledger.remember('b');
      await ledger.forget(['a']);
      expect([...(await ledger.recall()).keys()]).toEqual(['b']);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('createCloudStorageOwnTaskLedger', () => {
  it('writes one marker per task and lists them back by prefix', async () => {
    const objects = new Map<string, string>();
    const fetchImpl = (async (input: string | URL | Request, init: RequestInit = {}) => {
      const url = new URL(String(input));
      if (url.hostname === 'metadata.google.internal') return Response.json({ access_token: 'at' });
      if (init.method === 'POST') {
        objects.set(url.searchParams.get('name') ?? '', '2026-12-13T20:00:00.000Z');
        return Response.json({});
      }
      if (init.method === 'DELETE') {
        const name = decodeURIComponent(url.pathname.split('/o/')[1] ?? '');
        return new Response(null, { status: objects.delete(name) ? 204 : 404 });
      }
      const prefix = url.searchParams.get('prefix') ?? '';
      const items = [...objects].filter(([name]) => name.startsWith(prefix)).map(([name, timeCreated]) => ({ name, timeCreated }));
      return Response.json({ items });
    }) as typeof fetch;

    const ledger = createCloudStorageOwnTaskLedger({ bucket: 'b', prefix: 'task-watch/claude-created/', fetchImpl });
    await ledger.remember('t1');
    await ledger.remember('t2');
    expect([...objects.keys()].sort()).toEqual(['task-watch/claude-created/t1', 'task-watch/claude-created/t2']);
    expect(await ledger.recall()).toEqual(
      new Map([
        ['t1', '2026-12-13T20:00:00.000Z'],
        ['t2', '2026-12-13T20:00:00.000Z'],
      ])
    );
    await ledger.forget(['t1', 'missing']);
    expect([...(await ledger.recall()).keys()]).toEqual(['t2']);
  });
});
