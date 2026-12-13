// Wakes a Claude routine through its API trigger.
//
// A routine (scheduled task) in Claude can be given an API trigger in the
// Claude web app. That gives it a fire URL and a bearer token scoped to that
// one routine. Posting to the URL starts the routine's run, and the optional
// `text` reaches it inside a <routine-fire-payload> block marked as untrusted
// data, so the routine's own prompt decides what to do with it.
// Docs: https://platform.claude.com/docs/en/api/claude-code/routines-fire

import type { NotifyNewTasks } from '../../app/task-watch/new-task-watch.js';
import { formatNewTaskNotice } from '../../app/task-watch/new-task-watch.js';

type Fetch = typeof fetch;

export const ROUTINE_API_BASE = 'https://api.anthropic.com';
const ROUTINE_ID_PATTERN = /^trig_[A-Za-z0-9]+$/;

export interface RoutineTrigger {
  /** The routine's id, starting with trig_, from its fire URL. */
  readonly routineId: string;
  /** The routine's own API token (sk-ant-oat01-...), shown once when generated. */
  readonly token: string;
}

export interface RoutineNotifierOptions extends RoutineTrigger {
  readonly fetchImpl?: Fetch;
  readonly apiBase?: string;
}

export class RoutineFireError extends Error {
  readonly status: number;
  readonly errorType: string | undefined;

  constructor(status: number, errorType: string | undefined) {
    super(`Claude routine fire failed (HTTP ${status}${errorType ? `, ${errorType}` : ''})`);
    this.name = 'RoutineFireError';
    this.status = status;
    this.errorType = errorType;
  }
}

export function isRoutineId(value: string): boolean {
  return ROUTINE_ID_PATTERN.test(value);
}

/** Fires the routine once with the given text and returns the session it started. */
export async function fireRoutine(options: RoutineNotifierOptions, text: string): Promise<{ sessionId?: string }> {
  if (!isRoutineId(options.routineId)) throw new Error('Routine id must look like trig_...');
  const fetchImpl = options.fetchImpl ?? fetch;
  const url = `${options.apiBase ?? ROUTINE_API_BASE}/v1/claude_code/routines/${options.routineId}/fire`;

  const response = await fetchImpl(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${options.token}`,
      'anthropic-version': '2023-06-01',
      'anthropic-beta': 'experimental-cc-routine-2026-04-01',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text }),
  });

  const body = (await response.json().catch(() => ({}))) as {
    claude_code_session_id?: string;
    error?: { type?: string };
  };
  if (!response.ok) throw new RoutineFireError(response.status, body.error?.type);
  return { sessionId: body.claude_code_session_id };
}

/** A notifier for the new task watch that sends each batch of new tasks to one routine. */
export function createRoutineNotifier(options: RoutineNotifierOptions): NotifyNewTasks {
  return async (tasks, since) => {
    await fireRoutine(options, formatNewTaskNotice(tasks, since));
  };
}
