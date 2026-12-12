// Recurring Task Controller
// MCP tool handlers for Motion's recurring task series.

import type { MotionRecurringTasks } from '../../../app/recurring-tasks/motion-recurring-tasks.js';
import type { MotionRecurringTaskInfo } from '../../../services/motion/api/types.js';
import { RecurringTaskController } from '../v1-routes/routes/RecurringTaskControllerRoutes.js';
import { answer } from './tool-response.js';

export function createRecurringTaskController(deps: {
  readonly app: { readonly motionRecurringTasks: MotionRecurringTasks };
}): RecurringTaskController {
  const { motionRecurringTasks } = deps.app;

  return {
    listRecurringTasks: ({ workspaceId }) =>
      answer('list recurring tasks', async () => {
        const series = await motionRecurringTasks.list(workspaceId);
        return { recurringTasks: series.map(describeRecurringTask), count: series.length };
      }),

    createRecurringTask: request =>
      answer('create the recurring task', async () => describeRecurringTask(await motionRecurringTasks.create(request))),

    deleteRecurringTask: ({ recurringTaskId }) =>
      answer('delete the recurring task', async () => {
        await motionRecurringTasks.remove(recurringTaskId);
        return { deleted: recurringTaskId };
      }),
  };
}

function describeRecurringTask(series: MotionRecurringTaskInfo) {
  return {
    id: series.id,
    name: series.name,
    description: series.description ?? null,
    status: series.status?.name ?? null,
    priority: series.priority,
    workspace: { id: series.workspace?.id, name: series.workspace?.name },
    project: series.project ? { id: series.project.id, name: series.project.name } : null,
    assignee: series.assignee ? series.assignee.name ?? series.assignee.email : null,
    labels: (series.labels ?? []).map(label => label.name),
  };
}
