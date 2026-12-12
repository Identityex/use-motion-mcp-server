// Task shapes
// Pure helpers that translate between what a tool caller asks for and what
// Motion takes and returns.

import type {
  MotionPriority,
  MotionProjectInfo,
  MotionStatusInfo,
  MotionTaskInfo,
  MotionWorkspaceInfo,
} from '../../services/motion/api/types.js';

/** The broad status groups callers can ask for, whatever a workspace calls them. */
export const STATUS_CATEGORIES = ['TODO', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
export type StatusCategory = (typeof STATUS_CATEGORIES)[number];

/** Motion's priorities, plus URGENT, which older callers send for ASAP. */
export type PriorityInput = MotionPriority | 'URGENT';

export function toMotionPriority(priority: PriorityInput | undefined): MotionPriority | undefined {
  if (!priority) return undefined;
  return priority === 'URGENT' ? 'ASAP' : priority;
}

export function statusCategoryOf(status: MotionStatusInfo): StatusCategory {
  const name = status.name.trim().toLowerCase();
  if (name.startsWith('cancel')) return 'CANCELLED';
  if (status.isResolvedStatus) return 'COMPLETED';
  if (name === 'in progress') return 'IN_PROGRESS';
  return 'TODO';
}

function isStatusCategory(value: string): value is StatusCategory {
  return (STATUS_CATEGORIES as readonly string[]).includes(value);
}

/**
 * Finds the status a workspace uses for what the caller asked: either one of the
 * broad categories or one of the workspace's own status names.
 */
export function statusNameFor(requested: string, workspace: Pick<MotionWorkspaceInfo, 'name' | 'statuses'>): string {
  const statuses = workspace.statuses ?? [];
  const exact = statuses.find(status => status.name.toLowerCase() === requested.trim().toLowerCase());
  if (exact) return exact.name;

  const category = requested.trim().toUpperCase().replace(/\s+/g, '_');
  if (isStatusCategory(category)) {
    const match =
      category === 'TODO'
        ? statuses.find(status => status.isDefaultStatus) ?? statuses.find(status => statusCategoryOf(status) === 'TODO')
        : statuses.find(status => statusCategoryOf(status) === category);
    if (match) return match.name;
  }

  const names = statuses.map(status => status.name).join(', ');
  throw new Error(`The ${workspace.name} workspace has no status "${requested}". Its statuses are: ${names}`);
}

/** Whether a task is in what the caller asked for: a category or an exact status name. */
export function taskIsInStatus(task: Pick<MotionTaskInfo, 'status'>, requested: string): boolean {
  const category = requested.trim().toUpperCase().replace(/\s+/g, '_');
  if (isStatusCategory(category)) return statusCategoryOf(task.status) === category;
  return task.status.name.toLowerCase() === requested.trim().toLowerCase();
}

export interface TaskSummary {
  readonly id: string;
  readonly name: string;
  readonly status: string;
  readonly statusCategory: StatusCategory;
  readonly priority: string;
  readonly dueDate: string | null;
  readonly startOn: string | null;
  readonly duration: number | string | null;
  readonly completed: boolean;
  readonly workspace: { readonly id: string; readonly name: string };
  readonly project: { readonly id: string; readonly name: string } | null;
  readonly labels: readonly string[];
  readonly assignees: readonly string[];
  readonly scheduledStart: string | null;
  readonly schedulingIssue: boolean;
  readonly recurring: boolean;
}

/** The short form of a task used in lists, so a page of tasks stays readable. */
export function summarizeTask(task: MotionTaskInfo): TaskSummary {
  return {
    id: task.id,
    name: task.name,
    status: task.status?.name ?? 'Unknown',
    statusCategory: task.status ? statusCategoryOf(task.status) : 'TODO',
    priority: task.priority,
    dueDate: task.dueDate ?? null,
    startOn: task.startOn ?? null,
    duration: task.duration ?? null,
    completed: task.completed,
    workspace: { id: task.workspace?.id, name: task.workspace?.name },
    project: task.project ? { id: task.project.id, name: task.project.name } : null,
    labels: (task.labels ?? []).map(label => label.name),
    assignees: (task.assignees ?? []).map(person => person.name ?? person.email),
    scheduledStart: task.scheduledStart ?? null,
    schedulingIssue: task.schedulingIssue,
    recurring: Boolean(task.parentRecurringTaskId),
  };
}

/**
 * The full task, without the workspace's whole status and label lists that
 * Motion repeats on every task.
 */
export function describeTask(task: MotionTaskInfo) {
  const { workspace, project, ...rest } = task;
  return {
    ...rest,
    workspace: { id: workspace?.id, name: workspace?.name },
    project: project ? describeProject(project) : null,
  };
}

export function describeProject(project: MotionProjectInfo) {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    workspaceId: project.workspaceId,
    status: project.status?.name ?? null,
    createdTime: project.createdTime ?? null,
    updatedTime: project.updatedTime ?? null,
    customFieldValues: project.customFieldValues ?? {},
  };
}
