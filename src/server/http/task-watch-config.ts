// Settings for the new task watch, read from the environment.
//
// The watch is off unless MOTION_WATCH_SECRET is set. When it is on:
//  - MOTION_WATCH_SECRET: the bearer token Cloud Scheduler sends to
//    POST /watch/new-tasks (32+ characters, separate from MCP_AUTH_TOKEN).
//  - MOTION_WATCH_ROUTINE_ID / MOTION_WATCH_ROUTINE_TOKEN: the Claude routine
//    to wake and its API trigger token.
//  - MOTION_WATCH_STATE_BUCKET (+ optional MOTION_WATCH_STATE_OBJECT): a Cloud
//    Storage bucket for the watermark. Without it the watermark goes in
//    MOTION_WATCH_STATE_FILE (default .claude/motion/task-watch-state.json),
//    which Cloud Run loses whenever an instance stops.

import { isRoutineId } from '../../services/task-watch/routine-notifier.js';

export type TaskWatchStateLocation =
  | { readonly kind: 'cloud-storage'; readonly bucket: string; readonly objectName: string }
  | { readonly kind: 'file'; readonly path: string };

export interface TaskWatchConfig {
  readonly secret: string;
  readonly routineId: string;
  readonly routineToken: string;
  readonly state: TaskWatchStateLocation;
}

type Env = Readonly<Record<string, string | undefined>>;

const nonEmpty = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

export const DEFAULT_STATE_OBJECT = 'task-watch/state.json';
export const DEFAULT_STATE_FILE = '.claude/motion/task-watch-state.json';

/** Returns undefined when the watch is off; throws when it is half set up. */
export function loadTaskWatchConfig(env: Env = process.env): TaskWatchConfig | undefined {
  const secret = nonEmpty(env.MOTION_WATCH_SECRET);
  if (secret === undefined) return undefined;
  if (secret.length < 32) {
    throw new Error('MOTION_WATCH_SECRET must be at least 32 characters (try: openssl rand -hex 32)');
  }

  const routineId = nonEmpty(env.MOTION_WATCH_ROUTINE_ID);
  const routineToken = nonEmpty(env.MOTION_WATCH_ROUTINE_TOKEN);
  if (!routineId || !routineToken) {
    throw new Error('MOTION_WATCH_SECRET is set, so MOTION_WATCH_ROUTINE_ID and MOTION_WATCH_ROUTINE_TOKEN are required');
  }
  if (!isRoutineId(routineId)) {
    throw new Error('MOTION_WATCH_ROUTINE_ID must be the routine id from its fire URL, starting with trig_');
  }

  const bucket = nonEmpty(env.MOTION_WATCH_STATE_BUCKET);
  const state: TaskWatchStateLocation = bucket
    ? { kind: 'cloud-storage', bucket, objectName: nonEmpty(env.MOTION_WATCH_STATE_OBJECT) ?? DEFAULT_STATE_OBJECT }
    : { kind: 'file', path: nonEmpty(env.MOTION_WATCH_STATE_FILE) ?? DEFAULT_STATE_FILE };

  return { secret, routineId, routineToken, state };
}
