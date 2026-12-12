// Task list shaping
// Pure helpers that turn Motion's full task list into what a caller asked for.

import { MotionTask } from '../../types/motion-api.js';
import { motionStatusToString } from '../utils/type-mappers.js';

export interface TaskPage<T = MotionTask> {
  readonly tasks: T[];
  readonly nextCursor?: string;
}

/**
 * Names the broad status a task is in (TODO, IN_PROGRESS, COMPLETED or CANCELLED),
 * whatever the workspace calls its own statuses.
 */
export function taskStatusCategory(task: MotionTask): string {
  if (task.status && typeof task.status === 'object') {
    return motionStatusToString(task.status);
  }
  return typeof task.status === 'string' ? String(task.status).toUpperCase() : 'TODO';
}

/**
 * Cuts one page out of a task list. The cursor is the position the page starts at,
 * as returned in the previous page's nextCursor.
 */
export function pageOfTasks<T>(tasks: T[], limit?: number, cursor?: string): TaskPage<T> {
  const start = cursor && /^\d+$/.test(cursor) ? Number(cursor) : 0;
  if (!limit || limit <= 0) {
    return { tasks: tasks.slice(start) };
  }
  const end = start + limit;
  const page = tasks.slice(start, end);
  return end < tasks.length ? { tasks: page, nextCursor: String(end) } : { tasks: page };
}
