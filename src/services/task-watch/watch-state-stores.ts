// Where the new task watch keeps its watermark between checks.
//
// Cloud Run's disk is temporary, so in production the watermark lives in a
// Cloud Storage object, read and written with the service account's own token
// from the metadata server (no client library needed). Locally a JSON file does
// the same job. If the watermark is ever lost, the next check simply starts
// over from "now": nothing floods in, though tasks added in the gap are missed.

import { mkdir, readFile, writeFile } from 'fs/promises';
import { dirname } from 'path';
import type { TaskWatchState, TaskWatchStateStore } from '../../app/task-watch/new-task-watch.js';

type Fetch = typeof fetch;

const METADATA_TOKEN_URL =
  'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';
const STORAGE_API = 'https://storage.googleapis.com';

function parseState(text: string): TaskWatchState | undefined {
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object') return undefined;
  const { checkedAt, recentTaskIds } = parsed as Record<string, unknown>;
  if (typeof checkedAt !== 'string' || Number.isNaN(Date.parse(checkedAt))) return undefined;
  const ids = Array.isArray(recentTaskIds) ? recentTaskIds.filter((id): id is string => typeof id === 'string') : [];
  return { checkedAt, recentTaskIds: ids };
}

export interface CloudStorageStateStoreOptions {
  readonly bucket: string;
  readonly objectName: string;
  readonly fetchImpl?: Fetch;
}

/** Keeps the watermark in one Cloud Storage object, using the Cloud Run service account. */
export function createCloudStorageStateStore(options: CloudStorageStateStoreOptions): TaskWatchStateStore {
  const fetchImpl = options.fetchImpl ?? fetch;
  const bucket = encodeURIComponent(options.bucket);
  const object = encodeURIComponent(options.objectName);

  const accessToken = async (): Promise<string> => {
    const response = await fetchImpl(METADATA_TOKEN_URL, { headers: { 'Metadata-Flavor': 'Google' } });
    if (!response.ok) throw new Error(`Metadata server refused a token (HTTP ${response.status})`);
    const body = (await response.json()) as { access_token?: unknown };
    if (typeof body.access_token !== 'string') throw new Error('Metadata server sent no access token');
    return body.access_token;
  };

  return {
    load: async () => {
      const response = await fetchImpl(`${STORAGE_API}/storage/v1/b/${bucket}/o/${object}?alt=media`, {
        headers: { Authorization: `Bearer ${await accessToken()}` },
      });
      if (response.status === 404) return undefined;
      if (!response.ok) throw new Error(`Could not read the watch state (HTTP ${response.status})`);
      return parseState(await response.text());
    },
    save: async state => {
      const response = await fetchImpl(
        `${STORAGE_API}/upload/storage/v1/b/${bucket}/o?uploadType=media&name=${object}`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(state),
        }
      );
      if (!response.ok) throw new Error(`Could not save the watch state (HTTP ${response.status})`);
    },
  };
}

/** Keeps the watermark in a local JSON file, for running the server on your own machine. */
export function createFileStateStore(path: string): TaskWatchStateStore {
  return {
    load: async () => {
      try {
        return parseState(await readFile(path, 'utf8'));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
        throw error;
      }
    },
    save: async state => {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, JSON.stringify(state, null, 2), 'utf8');
    },
  };
}

/** Keeps the watermark in memory. For tests. */
export function createMemoryStateStore(initial?: TaskWatchState): TaskWatchStateStore & {
  readonly current: () => TaskWatchState | undefined;
} {
  let state = initial;
  return {
    load: async () => state,
    save: async next => {
      state = next;
    },
    current: () => state,
  };
}
