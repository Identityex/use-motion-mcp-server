// Settings for the new task watch, read from the environment.
//
// The watch is on once a caller is configured, in either or both ways:
//  - MOTION_WATCH_INVOKER: the service account Cloud Scheduler calls as, by its
//    unique id or email. The scheduler sends a Google-signed OIDC token whose
//    audience is MOTION_WATCH_AUDIENCE (default: MCP_PUBLIC_URL plus
//    /watch/new-tasks). No shared secret is needed.
//  - MOTION_WATCH_SECRET: a bearer token for callers that can't send OIDC
//    tokens, such as curl (32+ characters, separate from MCP_AUTH_TOKEN).
// When it is on:
//  - MOTION_WATCH_ROUTINE_ID / MOTION_WATCH_ROUTINE_TOKEN: the Claude routine
//    to wake and its API trigger token.
//  - MOTION_WATCH_STATE_BUCKET (+ optional MOTION_WATCH_STATE_OBJECT): a Cloud
//    Storage bucket for the watermark. Without it the watermark goes in
//    MOTION_WATCH_STATE_FILE (default .claude/motion/task-watch-state.json),
//    which Cloud Run loses whenever an instance stops.
// Tasks Claude creates through this server are recorded in the same place
// (under task-watch/claude-created/ in the bucket) so the watch skips them.

import { isRoutineId } from '../../services/task-watch/routine-notifier.js';

export type TaskWatchStateLocation =
  | { readonly kind: 'cloud-storage'; readonly bucket: string; readonly objectName: string }
  | { readonly kind: 'file'; readonly path: string };

export type OwnTaskLedgerLocation =
  | { readonly kind: 'cloud-storage'; readonly bucket: string; readonly prefix: string }
  | { readonly kind: 'file'; readonly path: string };

export interface TaskWatchCaller {
  readonly invoker: string;
  readonly audience: string;
}

export interface TaskWatchConfig {
  readonly secret?: string;
  /** The Google service account allowed to call the watch with an OIDC token. */
  readonly googleCaller?: TaskWatchCaller;
  readonly routineId: string;
  readonly routineToken: string;
  readonly state: TaskWatchStateLocation;
  /** Where tasks Claude creates are recorded, beside the watermark. */
  readonly ownTasks: OwnTaskLedgerLocation;
}

type Env = Readonly<Record<string, string | undefined>>;

const nonEmpty = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

export const TASK_WATCH_PATH = '/watch/new-tasks';
export const DEFAULT_STATE_OBJECT = 'task-watch/state.json';
export const DEFAULT_STATE_FILE = '.claude/motion/task-watch-state.json';
export const OWN_TASKS_PREFIX = 'task-watch/claude-created/';
export const DEFAULT_OWN_TASKS_FILE = '.claude/motion/task-watch-own-tasks.json';

/** Returns undefined when the watch is off; throws when it is half set up. */
export function loadTaskWatchConfig(env: Env = process.env): TaskWatchConfig | undefined {
  const secret = nonEmpty(env.MOTION_WATCH_SECRET);
  const invoker = nonEmpty(env.MOTION_WATCH_INVOKER);
  if (secret === undefined && invoker === undefined) return undefined;
  if (secret !== undefined && secret.length < 32) {
    throw new Error('MOTION_WATCH_SECRET must be at least 32 characters (try: openssl rand -hex 32)');
  }

  let googleCaller: TaskWatchCaller | undefined;
  if (invoker !== undefined) {
    const publicUrl = nonEmpty(env.MCP_PUBLIC_URL)?.replace(/\/+$/, '');
    const audience = nonEmpty(env.MOTION_WATCH_AUDIENCE) ?? (publicUrl ? `${publicUrl}${TASK_WATCH_PATH}` : undefined);
    if (!audience) {
      throw new Error('MOTION_WATCH_INVOKER is set, so MOTION_WATCH_AUDIENCE or MCP_PUBLIC_URL is required');
    }
    googleCaller = { invoker, audience };
  }

  const routineId = nonEmpty(env.MOTION_WATCH_ROUTINE_ID);
  const routineToken = nonEmpty(env.MOTION_WATCH_ROUTINE_TOKEN);
  if (!routineId || !routineToken) {
    throw new Error('The new task watch is on, so MOTION_WATCH_ROUTINE_ID and MOTION_WATCH_ROUTINE_TOKEN are required');
  }
  if (!isRoutineId(routineId)) {
    throw new Error('MOTION_WATCH_ROUTINE_ID must be the routine id from its fire URL, starting with trig_');
  }

  const bucket = nonEmpty(env.MOTION_WATCH_STATE_BUCKET);
  const state: TaskWatchStateLocation = bucket
    ? { kind: 'cloud-storage', bucket, objectName: nonEmpty(env.MOTION_WATCH_STATE_OBJECT) ?? DEFAULT_STATE_OBJECT }
    : { kind: 'file', path: nonEmpty(env.MOTION_WATCH_STATE_FILE) ?? DEFAULT_STATE_FILE };

  const ownTasks: OwnTaskLedgerLocation = bucket
    ? { kind: 'cloud-storage', bucket, prefix: OWN_TASKS_PREFIX }
    : { kind: 'file', path: DEFAULT_OWN_TASKS_FILE };

  return { secret, googleCaller, routineId, routineToken, state, ownTasks };
}
