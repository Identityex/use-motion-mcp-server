// Motion recurring tasks
// Motion's API can list, create and delete recurring tasks, but not change one.

import type { MotionApi } from '../../services/motion/api/motion-api.js';
import type { MotionRecurringTaskInfo } from '../../services/motion/api/types.js';
import { withoutUndefined } from '../tasks/motion-tasks.js';
import type { MotionDirectory } from '../workspace/motion-directory.js';

export interface CreateMotionRecurringTask {
  readonly name: string;
  readonly frequency: string;
  readonly workspaceId?: string;
  readonly assigneeId?: string;
  readonly description?: string;
  readonly priority?: 'HIGH' | 'MEDIUM';
  readonly duration?: number | 'REMINDER';
  readonly deadlineType?: 'HARD' | 'SOFT';
  readonly startingOn?: string;
  readonly idealTime?: string;
  readonly schedule?: string;
}

export interface MotionRecurringTasks {
  readonly list: (workspaceId?: string) => Promise<MotionRecurringTaskInfo[]>;
  readonly create: (request: CreateMotionRecurringTask) => Promise<MotionRecurringTaskInfo>;
  readonly remove: (recurringTaskId: string) => Promise<void>;
}

export function createMotionRecurringTasks(deps: {
  readonly api: MotionApi;
  readonly directory: MotionDirectory;
}): MotionRecurringTasks {
  const { api, directory } = deps;
  return {
    list: async workspaceId => {
      if (workspaceId) return api.recurringTasks.list(workspaceId);
      const workspaces = await api.workspaces.list();
      const perWorkspace = [];
      for (const workspace of workspaces) {
        perWorkspace.push(await api.recurringTasks.list(workspace.id));
      }
      return perWorkspace.flat();
    },

    create: async request =>
      api.recurringTasks.create({
        name: request.name,
        frequency: request.frequency,
        workspaceId: await directory.resolveWorkspaceId({ workspaceId: request.workspaceId }),
        assigneeId: request.assigneeId ?? (await directory.currentUserId()),
        ...withoutUndefined({
          description: request.description,
          priority: request.priority,
          duration: request.duration,
          deadlineType: request.deadlineType,
          startingOn: request.startingOn,
          idealTime: request.idealTime,
          schedule: request.schedule,
        }),
      }),

    remove: recurringTaskId => api.recurringTasks.remove(recurringTaskId),
  };
}
