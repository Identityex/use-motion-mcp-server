// Motion API
// One function per endpoint in Motion's public API reference, grouped by area.
// Every call goes through the client's rate-limit queue.

import type { MotionClient } from '../client.js';
import { collectMotionList } from '../list-response.js';
import type {
  CustomFieldTarget,
  MotionCommentInfo,
  MotionCustomFieldFields,
  MotionCustomFieldInfo,
  MotionCustomFieldValueInput,
  MotionLabel,
  MotionPerson,
  MotionProjectFields,
  MotionProjectInfo,
  MotionRecurringTaskFields,
  MotionRecurringTaskInfo,
  MotionScheduleInfo,
  MotionStatusInfo,
  MotionTaskChanges,
  MotionTaskFields,
  MotionTaskInfo,
  MotionTaskQuery,
  MotionWorkspaceInfo,
} from './types.js';

export interface MotionApi {
  readonly workspaces: {
    readonly list: () => Promise<MotionWorkspaceInfo[]>;
  };
  readonly tasks: {
    readonly list: (query: MotionTaskQuery) => Promise<MotionTaskInfo[]>;
    readonly get: (taskId: string) => Promise<MotionTaskInfo>;
    readonly create: (fields: MotionTaskFields) => Promise<MotionTaskInfo>;
    readonly update: (taskId: string, changes: MotionTaskChanges) => Promise<MotionTaskInfo>;
    readonly remove: (taskId: string) => Promise<void>;
    readonly moveToWorkspace: (taskId: string, workspaceId: string, assigneeId?: string) => Promise<MotionTaskInfo>;
    readonly unassign: (taskId: string) => Promise<void>;
  };
  readonly projects: {
    readonly list: (workspaceId: string) => Promise<MotionProjectInfo[]>;
    readonly get: (projectId: string) => Promise<MotionProjectInfo>;
    readonly create: (fields: MotionProjectFields) => Promise<MotionProjectInfo>;
  };
  readonly recurringTasks: {
    readonly list: (workspaceId: string) => Promise<MotionRecurringTaskInfo[]>;
    readonly create: (fields: MotionRecurringTaskFields) => Promise<MotionRecurringTaskInfo>;
    readonly remove: (recurringTaskId: string) => Promise<void>;
  };
  readonly comments: {
    readonly list: (taskId: string) => Promise<MotionCommentInfo[]>;
    readonly create: (taskId: string, content: string) => Promise<MotionCommentInfo>;
  };
  readonly customFields: {
    readonly list: (workspaceId: string) => Promise<MotionCustomFieldInfo[]>;
    readonly create: (workspaceId: string, fields: MotionCustomFieldFields) => Promise<{ id: string; type: string }>;
    readonly remove: (workspaceId: string, customFieldId: string) => Promise<void>;
    readonly setValue: (
      target: CustomFieldTarget,
      targetId: string,
      value: MotionCustomFieldValueInput
    ) => Promise<{ type: string; value: unknown }>;
    readonly removeValue: (target: CustomFieldTarget, targetId: string, valueId: string) => Promise<void>;
  };
  readonly statuses: {
    readonly list: (workspaceId?: string) => Promise<MotionStatusInfo[]>;
  };
  readonly users: {
    readonly list: (filters: { workspaceId?: string; teamId?: string }) => Promise<MotionPerson[]>;
    readonly me: () => Promise<MotionPerson>;
  };
  readonly schedules: {
    readonly list: () => Promise<MotionScheduleInfo[]>;
  };
}

/**
 * A workspace as GET /workspaces sends it: the statuses come as taskStatuses and
 * the labels as bare names, unlike the workspace Motion puts on each task.
 */
interface MotionWorkspaceResponse extends Omit<MotionWorkspaceInfo, 'statuses' | 'labels'> {
  readonly taskStatuses?: readonly MotionStatusInfo[];
  readonly statuses?: readonly MotionStatusInfo[];
  readonly labels?: ReadonlyArray<string | MotionLabel>;
}

/** Puts a listed workspace in the same shape as the workspace on a task. */
export function toWorkspaceInfo(workspace: MotionWorkspaceResponse): MotionWorkspaceInfo {
  const { taskStatuses, statuses, labels, ...rest } = workspace;
  return {
    ...rest,
    statuses: statuses ?? taskStatuses ?? [],
    labels: (labels ?? []).map(label => (typeof label === 'string' ? { name: label } : label)),
  };
}

export function createMotionApi(client: MotionClient): MotionApi {
  const get = <T>(path: string, label: string, params?: Record<string, string | boolean | undefined>) =>
    client.send<T>({ method: 'GET', path, params, label });

  const listEvery = <T>(path: string, itemsKey: string, label: string, params: Record<string, string | boolean | undefined> = {}) =>
    collectMotionList<T>(cursor => get<unknown>(path, label, { ...params, cursor }), itemsKey);

  const id = encodeURIComponent;

  return {
    workspaces: {
      list: async () =>
        (await listEvery<MotionWorkspaceResponse>('/workspaces', 'workspaces', 'list workspaces')).map(toWorkspaceInfo),
    },

    tasks: {
      list: query =>
        listEvery<MotionTaskInfo>('/tasks', 'tasks', 'list tasks', {
          workspaceId: query.workspaceId,
          projectId: query.projectId,
          assigneeId: query.assigneeId,
          label: query.label,
          name: query.name,
          // Motion reads one status per request reliably; more are filtered by the caller.
          status: query.status?.length === 1 ? query.status[0] : undefined,
          includeAllStatuses: query.status?.length === 1 ? undefined : query.includeAllStatuses,
        }),
      get: taskId => get<MotionTaskInfo>(`/tasks/${id(taskId)}`, 'get task'),
      create: fields => client.send({ method: 'POST', path: '/tasks', body: fields, label: 'create task' }),
      update: (taskId, changes) =>
        client.send({ method: 'PATCH', path: `/tasks/${id(taskId)}`, body: changes, label: 'update task' }),
      remove: taskId => client.send({ method: 'DELETE', path: `/tasks/${id(taskId)}`, label: 'delete task' }),
      moveToWorkspace: (taskId, workspaceId, assigneeId) =>
        client.send({
          method: 'PATCH',
          path: `/tasks/${id(taskId)}/move`,
          body: assigneeId ? { workspaceId, assigneeId } : { workspaceId },
          label: 'move task to workspace',
        }),
      unassign: taskId =>
        client.send({ method: 'DELETE', path: `/tasks/${id(taskId)}/assignee`, label: 'unassign task' }),
    },

    projects: {
      list: workspaceId => listEvery<MotionProjectInfo>('/projects', 'projects', 'list projects', { workspaceId }),
      get: projectId => get<MotionProjectInfo>(`/projects/${id(projectId)}`, 'get project'),
      create: fields => client.send({ method: 'POST', path: '/projects', body: fields, label: 'create project' }),
    },

    recurringTasks: {
      list: workspaceId =>
        listEvery<MotionRecurringTaskInfo>('/recurring-tasks', 'tasks', 'list recurring tasks', { workspaceId }),
      create: fields =>
        client.send({ method: 'POST', path: '/recurring-tasks', body: fields, label: 'create recurring task' }),
      remove: recurringTaskId =>
        client.send({ method: 'DELETE', path: `/recurring-tasks/${id(recurringTaskId)}`, label: 'delete recurring task' }),
    },

    comments: {
      list: taskId => listEvery<MotionCommentInfo>('/comments', 'comments', 'list comments', { taskId }),
      create: (taskId, content) =>
        client.send({ method: 'POST', path: '/comments', body: { taskId, content }, label: 'create comment' }),
    },

    customFields: {
      list: async workspaceId =>
        asArray<MotionCustomFieldInfo>(
          await get<unknown>(`/beta/workspaces/${id(workspaceId)}/custom-fields`, 'list custom fields'),
          'customFields'
        ),
      create: (workspaceId, fields) =>
        client.send({
          method: 'POST',
          path: `/beta/workspaces/${id(workspaceId)}/custom-fields`,
          body: fields,
          label: 'create custom field',
        }),
      remove: (workspaceId, customFieldId) =>
        client.send({
          method: 'DELETE',
          path: `/beta/workspaces/${id(workspaceId)}/custom-fields/${id(customFieldId)}`,
          label: 'delete custom field',
        }),
      setValue: (target, targetId, value) =>
        client.send({
          method: 'POST',
          path: `/beta/custom-field-values/${target}/${id(targetId)}`,
          body: value,
          label: `set ${target} custom field`,
        }),
      removeValue: (target, targetId, valueId) =>
        client.send({
          method: 'DELETE',
          path: `/beta/custom-field-values/${target}/${id(targetId)}/custom-fields/${id(valueId)}`,
          label: `remove ${target} custom field`,
        }),
    },

    statuses: {
      list: async workspaceId =>
        asArray<MotionStatusInfo | { status: MotionStatusInfo }>(
          await get<unknown>('/statuses', 'list statuses', { workspaceId }),
          'statuses'
        ).map(item => ('status' in item && typeof item.status === 'object' ? item.status : (item as MotionStatusInfo))),
    },

    users: {
      list: filters => listEvery<MotionPerson>('/users', 'users', 'list users', filters),
      me: () => get<MotionPerson>('/users/me', 'get current user'),
    },

    schedules: {
      list: async () => asArray<MotionScheduleInfo>(await get<unknown>('/schedules', 'list schedules'), 'schedules'),
    },
  };
}

/** Motion answers some lists with a bare array and others wrapped in an object. */
export function asArray<T>(body: unknown, itemsKey: string): T[] {
  if (Array.isArray(body)) return body as T[];
  if (body && typeof body === 'object' && Array.isArray((body as Record<string, unknown>)[itemsKey])) {
    return (body as Record<string, T[]>)[itemsKey] ?? [];
  }
  throw new Error(`Unexpected Motion response: expected a list of ${itemsKey}`);
}
