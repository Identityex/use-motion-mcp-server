// Remembers the tasks Claude creates through this server, so the new task watch
// can leave them out. Motion records the API key's owner as every task's
// creator, so without this a task Claude adds would wake Claude again.
//
// In Cloud Storage each created task gets its own small marker object, so two
// tasks created at once never overwrite each other's record. Markers are
// removed once the watch has skipped their task, or after a day.

import { mkdir, readFile, writeFile } from 'fs/promises';
import { dirname } from 'path';
import type { OwnTaskLedger } from '../../app/task-watch/new-task-watch.js';
import type { MotionClient, MotionRequest } from '../motion/client.js';

type Fetch = typeof fetch;

const METADATA_TOKEN_URL =
  'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';
const STORAGE_API = 'https://storage.googleapis.com';

export interface CloudStorageLedgerOptions {
  readonly bucket: string;
  /** Folder for the markers, e.g. task-watch/claude-created/ */
  readonly prefix: string;
  readonly fetchImpl?: Fetch;
}

export function createCloudStorageOwnTaskLedger(options: CloudStorageLedgerOptions): OwnTaskLedger {
  const fetchImpl = options.fetchImpl ?? fetch;
  const bucket = encodeURIComponent(options.bucket);
  const prefix = options.prefix.endsWith('/') ? options.prefix : `${options.prefix}/`;
  const objectPath = (taskId: string) => encodeURIComponent(`${prefix}${taskId}`);

  const authHeader = async (): Promise<Record<string, string>> => {
    const response = await fetchImpl(METADATA_TOKEN_URL, { headers: { 'Metadata-Flavor': 'Google' } });
    if (!response.ok) throw new Error(`Metadata server refused a token (HTTP ${response.status})`);
    const body = (await response.json()) as { access_token?: unknown };
    if (typeof body.access_token !== 'string') throw new Error('Metadata server sent no access token');
    return { Authorization: `Bearer ${body.access_token}` };
  };

  return {
    remember: async taskId => {
      const response = await fetchImpl(
        `${STORAGE_API}/upload/storage/v1/b/${bucket}/o?uploadType=media&name=${objectPath(taskId)}`,
        { method: 'POST', headers: { ...(await authHeader()), 'Content-Type': 'text/plain' }, body: '' }
      );
      if (!response.ok) throw new Error(`Could not record a created task (HTTP ${response.status})`);
    },
    recall: async () => {
      const headers = await authHeader();
      const remembered = new Map<string, string>();
      let pageToken: string | undefined;
      do {
        const query = new URLSearchParams({ prefix, fields: 'items(name,timeCreated),nextPageToken' });
        if (pageToken) query.set('pageToken', pageToken);
        const response = await fetchImpl(`${STORAGE_API}/storage/v1/b/${bucket}/o?${query}`, { headers });
        if (!response.ok) throw new Error(`Could not list created tasks (HTTP ${response.status})`);
        const body = (await response.json()) as {
          items?: Array<{ name?: string; timeCreated?: string }>;
          nextPageToken?: string;
        };
        for (const item of body.items ?? []) {
          if (item.name?.startsWith(prefix) && item.timeCreated) {
            remembered.set(item.name.slice(prefix.length), item.timeCreated);
          }
        }
        pageToken = body.nextPageToken;
      } while (pageToken);
      return remembered;
    },
    forget: async taskIds => {
      const headers = await authHeader();
      await Promise.all(
        taskIds.map(async taskId => {
          const response = await fetchImpl(`${STORAGE_API}/storage/v1/b/${bucket}/o/${objectPath(taskId)}`, {
            method: 'DELETE',
            headers,
          });
          if (!response.ok && response.status !== 404) {
            throw new Error(`Could not clear a created task record (HTTP ${response.status})`);
          }
        })
      );
    },
  };
}

/** Keeps the record in a local JSON file, for running the server on your own machine. */
export function createFileOwnTaskLedger(path: string): OwnTaskLedger {
  const read = async (): Promise<Record<string, string>> => {
    try {
      const parsed: unknown = JSON.parse(await readFile(path, 'utf8'));
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
      throw error;
    }
  };
  const write = async (entries: Record<string, string>) => {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify(entries, null, 2), 'utf8');
  };
  return {
    remember: async taskId => write({ ...(await read()), [taskId]: new Date().toISOString() }),
    recall: async () => new Map(Object.entries(await read())),
    forget: async taskIds => {
      const drop = new Set(taskIds);
      await write(Object.fromEntries(Object.entries(await read()).filter(([id]) => !drop.has(id))));
    },
  };
}

/** Keeps the record in memory. For tests. */
export function createMemoryOwnTaskLedger(): OwnTaskLedger {
  let entries = new Map<string, string>();
  return {
    remember: async taskId => {
      entries = new Map(entries).set(taskId, new Date().toISOString());
    },
    recall: async () => new Map(entries),
    forget: async taskIds => {
      const drop = new Set(taskIds);
      entries = new Map([...entries].filter(([id]) => !drop.has(id)));
    },
  };
}

export type TaskCreatedListener = (taskId: string) => Promise<void>;

const createdTaskId = (result: unknown): string | undefined => {
  const id = (result as { id?: unknown } | null)?.id;
  return typeof id === 'string' ? id : undefined;
};

const isTaskCreate = (request: MotionRequest): boolean => request.method === 'POST' && request.path === '/tasks';

/**
 * Wraps a Motion client so every task it creates is reported to the listener.
 * Both ways of creating a task (createTask and send POST /tasks) are covered.
 * A failure to record never fails the create: the worst case is one extra wake.
 */
export function reportingCreatedTasks(
  client: MotionClient,
  onTaskCreated: TaskCreatedListener,
  onRecordFailed: (error: unknown) => void = () => {}
): MotionClient {
  const report = async (result: unknown) => {
    const taskId = createdTaskId(result);
    if (!taskId) return;
    try {
      await onTaskCreated(taskId);
    } catch (error) {
      onRecordFailed(error);
    }
  };
  return {
    ...client,
    createTask: async data => {
      const task = await client.createTask(data);
      await report(task);
      return task;
    },
    send: async <T>(request: MotionRequest): Promise<T> => {
      const result = await client.send<T>(request);
      if (isTaskCreate(request)) await report(result);
      return result;
    },
  };
}
