// Motion tasks
// Reads and writes tasks in Motion. Callers speak in projects, broad statuses
// and Motion's own priorities; this module fills in what Motion's API requires.

import type { MotionApi } from '../../services/motion/api/motion-api.js';
import type {
  MotionAutoSchedule,
  MotionDuration,
  MotionTaskFields,
  MotionTaskInfo,
} from '../../services/motion/api/types.js';
import { pageOfTasks } from '../../services/motion/task-list.js';
import type { MotionDirectory } from '../workspace/motion-directory.js';
import {
  type PriorityInput,
  statusNameFor,
  taskIsInStatus,
  toMotionPriority,
} from './task-shapes.js';

export interface ListMotionTasks {
  readonly workspaceId?: string;
  readonly projectId?: string;
  readonly assigneeId?: string;
  readonly label?: string;
  readonly name?: string;
  /** A broad status (TODO, IN_PROGRESS, COMPLETED, CANCELLED) or a workspace's own status name. */
  readonly status?: string;
  readonly limit?: number;
  readonly cursor?: string;
}

export interface TaskDetails {
  readonly name?: string;
  readonly description?: string;
  readonly priority?: PriorityInput;
  readonly status?: string;
  readonly dueDate?: string;
  readonly duration?: MotionDuration;
  readonly labels?: readonly string[];
  readonly assigneeId?: string;
  readonly autoScheduled?: MotionAutoSchedule | null;
}

export interface CreateMotionTask extends TaskDetails {
  readonly name: string;
  readonly projectId?: string;
  readonly workspaceId?: string;
  /** Leaves the task with no assignee instead of assigning it to the account owner. */
  readonly unassigned?: boolean;
}

export interface UpdateMotionTask extends TaskDetails {
  readonly taskId: string;
  /** A project in the task's workspace or another one; null takes it out of its project. */
  readonly projectId?: string | null;
}

export interface MoveMotionTask {
  readonly taskId: string;
  readonly projectId?: string | null;
  readonly workspaceId?: string;
  readonly assigneeId?: string;
}

export interface MotionTasks {
  readonly list: (request: ListMotionTasks) => Promise<{ tasks: MotionTaskInfo[]; nextCursor?: string; total: number }>;
  readonly get: (taskId: string) => Promise<MotionTaskInfo>;
  readonly create: (request: CreateMotionTask) => Promise<MotionTaskInfo>;
  readonly update: (request: UpdateMotionTask) => Promise<MotionTaskInfo>;
  readonly complete: (taskId: string) => Promise<MotionTaskInfo>;
  readonly move: (request: MoveMotionTask) => Promise<MotionTaskInfo>;
  readonly remove: (taskId: string) => Promise<void>;
  readonly unassign: (taskId: string) => Promise<void>;
}

export function createMotionTasks(deps: {
  readonly api: MotionApi;
  readonly directory: MotionDirectory;
}): MotionTasks {
  const { api, directory } = deps;

  const statusIn = async (workspaceId: string, requested: string | undefined) =>
    requested ? statusNameFor(requested, await directory.workspace(workspaceId)) : undefined;

  // Motion's update takes the whole task: name and workspace are required, and a
  // missing status falls back to the workspace default. So every update sends
  // the task's current name, workspace and status unless they are changing.
  const update = async (task: MotionTaskInfo, changes: TaskDetails & { projectId?: string | null }) => {
    const workspaceId = task.workspace.id;
    const fields: MotionTaskFields = {
      name: changes.name ?? task.name,
      workspaceId,
      status: (await statusIn(workspaceId, changes.status)) ?? task.status.name,
      ...withoutUndefined({
        description: changes.description,
        priority: toMotionPriority(changes.priority),
        dueDate: changes.dueDate,
        duration: changes.duration,
        labels: changes.labels,
        assigneeId: changes.assigneeId,
        autoScheduled: changes.autoScheduled,
        projectId: changes.projectId,
      }),
    };
    return api.tasks.update(task.id, fields);
  };

  const move = async (request: MoveMotionTask) => {
    const task = await api.tasks.get(request.taskId);
    const targetWorkspaceId =
      request.workspaceId ?? (request.projectId ? (await api.projects.get(request.projectId)).workspaceId : undefined);
    const inPlace =
      targetWorkspaceId && targetWorkspaceId !== task.workspace.id
        ? await api.tasks.moveToWorkspace(task.id, targetWorkspaceId, request.assigneeId)
        : task;
    return request.projectId === undefined ? inPlace : update(inPlace, { projectId: request.projectId });
  };

  return {
    list: async request => {
      const everyTask = await api.tasks.list({
        workspaceId: request.workspaceId,
        projectId: request.projectId,
        assigneeId: request.assigneeId,
        label: request.label,
        name: request.name,
        includeAllStatuses: true,
      });
      const matching = request.status ? everyTask.filter(task => taskIsInStatus(task, request.status!)) : everyTask;
      return { ...pageOfTasks(matching, request.limit, request.cursor), total: matching.length };
    },

    get: taskId => api.tasks.get(taskId),

    create: async request => {
      const workspaceId = await directory.resolveWorkspaceId(request);
      const assigneeId = request.assigneeId ?? (request.unassigned ? undefined : await directory.currentUserId());
      return api.tasks.create({
        name: request.name,
        workspaceId,
        ...withoutUndefined({
          projectId: request.projectId,
          description: request.description,
          priority: toMotionPriority(request.priority),
          status: await statusIn(workspaceId, request.status),
          dueDate: request.dueDate,
          duration: request.duration,
          labels: request.labels,
          assigneeId,
          autoScheduled: request.autoScheduled,
        }),
      });
    },

    update: async request => {
      const { taskId, projectId, ...details } = request;
      const task = await api.tasks.get(taskId);
      // A project in another workspace needs the task moved to that workspace first.
      const targetWorkspaceId = projectId ? (await api.projects.get(projectId)).workspaceId : task.workspace.id;
      const inPlace =
        targetWorkspaceId !== task.workspace.id ? await api.tasks.moveToWorkspace(task.id, targetWorkspaceId) : task;
      return update(inPlace, { ...details, projectId });
    },

    complete: async taskId => update(await api.tasks.get(taskId), { status: 'COMPLETED' }),

    move,

    remove: taskId => api.tasks.remove(taskId),

    unassign: taskId => api.tasks.unassign(taskId),
  };
}

export function withoutUndefined<T extends Record<string, unknown>>(fields: T): Partial<T> {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Partial<T>;
}
