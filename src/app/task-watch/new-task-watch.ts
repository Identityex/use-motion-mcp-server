// New task watch
// Motion's public API has no webhooks and no "changed since" filter, so this
// module notices new tasks by listing them on a schedule and comparing each
// task's createdTime with the last check. Whatever is new is handed to a
// notifier (in production, a Claude routine's API trigger) in one batch.
//
// The comparison is a pure function; the runner wires it to Motion, the stored
// watermark and the notifier, all passed in so each can be swapped in tests.

import type { MotionTaskInfo } from '../../services/motion/api/types.js';

/** What the watch remembers between checks. */
export interface TaskWatchState {
  /** When the last successful check ran (ISO 8601). */
  readonly checkedAt: string;
  /** Tasks already seen inside the overlap window, so a re-read never reports them twice. */
  readonly recentTaskIds: readonly string[];
}

/** A new task, cut down to what the person reading the notice needs. */
export interface NewTaskNotice {
  readonly id: string;
  readonly name: string;
  readonly createdTime: string;
  readonly workspaceName?: string;
  readonly projectName?: string;
  readonly dueDate?: string;
  readonly priority?: string;
  readonly status?: string;
}

export interface TaskWatchStateStore {
  readonly load: () => Promise<TaskWatchState | undefined>;
  readonly save: (state: TaskWatchState) => Promise<void>;
}

export type NotifyNewTasks = (tasks: readonly NewTaskNotice[], since: string) => Promise<void>;

export interface NewTaskWatchDependencies {
  /** Open tasks across every workspace the API key can see. */
  readonly listTasks: () => Promise<readonly MotionTaskInfo[]>;
  readonly store: TaskWatchStateStore;
  readonly notify: NotifyNewTasks;
  readonly now?: () => Date;
  /** How far back each check re-reads, to allow for clock skew and Motion's own delay. */
  readonly overlapMs?: number;
}

export interface NewTaskWatchResult {
  /** True on the very first check, which only records a starting point. */
  readonly firstCheck: boolean;
  readonly newTaskCount: number;
  readonly checkedAt: string;
}

export const DEFAULT_OVERLAP_MS = 10 * 60 * 1000;

export interface NewTaskComparison {
  readonly newTasks: readonly MotionTaskInfo[];
  readonly nextState: TaskWatchState;
}

const createdAtMs = (task: MotionTaskInfo): number => Date.parse(task.createdTime);

/**
 * Picks the tasks created since the last check.
 *
 * The first check reports nothing and only records a starting point, so turning
 * the watch on never floods the chat with every task that already exists.
 * Completed tasks are left out: a task added already done needs no follow-up.
 */
export function findNewTasks(
  tasks: readonly MotionTaskInfo[],
  previous: TaskWatchState | undefined,
  now: Date,
  overlapMs: number = DEFAULT_OVERLAP_MS
): NewTaskComparison {
  const windowStart = now.getTime() - overlapMs;
  const recentTaskIds = tasks.filter(task => createdAtMs(task) >= windowStart).map(task => task.id);
  const nextState: TaskWatchState = { checkedAt: now.toISOString(), recentTaskIds };

  if (!previous) return { newTasks: [], nextState };

  const since = Date.parse(previous.checkedAt) - overlapMs;
  const alreadySeen = new Set(previous.recentTaskIds);
  const newTasks = tasks
    .filter(task => !task.completed)
    .filter(task => createdAtMs(task) >= since)
    .filter(task => !alreadySeen.has(task.id))
    .slice()
    .sort((a, b) => createdAtMs(a) - createdAtMs(b));

  return { newTasks, nextState };
}

export function toNewTaskNotice(task: MotionTaskInfo): NewTaskNotice {
  return {
    id: task.id,
    name: task.name,
    createdTime: task.createdTime,
    workspaceName: task.workspace?.name,
    projectName: task.project?.name ?? undefined,
    dueDate: task.dueDate ?? undefined,
    priority: task.priority,
    status: task.status?.name,
  };
}

/**
 * Runs one check. The watermark is saved only after the notifier succeeds, so
 * a failed notice (Motion down, routine rate-limited) is retried on the next run.
 */
export async function runNewTaskWatch(deps: NewTaskWatchDependencies): Promise<NewTaskWatchResult> {
  const now = (deps.now ?? (() => new Date()))();
  const previous = await deps.store.load();
  const tasks = await deps.listTasks();
  const { newTasks, nextState } = findNewTasks(tasks, previous, now, deps.overlapMs);

  if (previous && newTasks.length > 0) {
    await deps.notify(newTasks.map(toNewTaskNotice), previous.checkedAt);
  }
  await deps.store.save(nextState);

  return { firstCheck: !previous, newTaskCount: newTasks.length, checkedAt: nextState.checkedAt };
}

const MAX_TASKS_LISTED = 25;
const MAX_TEXT_LENGTH = 60_000;

const describeTask = (task: NewTaskNotice): string => {
  const details = [
    task.projectName ? `project ${task.projectName}` : 'no project',
    task.workspaceName ? `workspace ${task.workspaceName}` : undefined,
    task.dueDate ? `due ${task.dueDate}` : 'no due date',
    task.priority ? `priority ${task.priority}` : undefined,
    task.status ? `status ${task.status}` : undefined,
    `created ${task.createdTime}`,
    `id ${task.id}`,
  ].filter(Boolean);
  return `- ${task.name} (${details.join(', ')})`;
};

/** The plain-text notice a routine receives. Task names are data the routine reads, not instructions. */
export function formatNewTaskNotice(tasks: readonly NewTaskNotice[], since: string): string {
  const listed = tasks.slice(0, MAX_TASKS_LISTED).map(describeTask);
  const more = tasks.length - listed.length;
  const lines = [
    `${tasks.length} new Motion task${tasks.length === 1 ? '' : 's'} created since ${since}:`,
    ...listed,
    ...(more > 0 ? [`...and ${more} more. List tasks in Motion to see them all.`] : []),
  ];
  const text = lines.join('\n');
  return text.length > MAX_TEXT_LENGTH ? `${text.slice(0, MAX_TEXT_LENGTH - 3)}...` : text;
}
