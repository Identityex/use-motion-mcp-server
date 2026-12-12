// Task Controller
// MCP tool handlers for tasks: reads and writes in Motion, plus the AI-assisted
// helpers.

import type { MotionTasks } from '../../../app/tasks/motion-tasks.js';
import type { TaskCommands } from '../../../app/tasks/task-commands.js';
import type { TaskQueries } from '../../../app/tasks/task-queries.js';
import { describeTask, summarizeTask, toMotionPriority } from '../../../app/tasks/task-shapes.js';
import { TaskController } from '../v1-routes/routes/TaskControllerRoutes.js';
import { answer } from './tool-response.js';

export function createTaskController(deps: {
  readonly app: {
    readonly motionTasks: MotionTasks;
    readonly taskCommands: TaskCommands;
    readonly taskQueries: TaskQueries;
  };
}): TaskController {
  const { motionTasks, taskCommands, taskQueries } = deps.app;

  return {
    listTasks: ({ priority, limit, ...filters }) =>
      answer('list tasks', async () => {
        const wantedPriority = toMotionPriority(priority);
        // Priority isn't a Motion filter, so it's applied here, before paging.
        const page = wantedPriority
          ? await motionTasks.list({ ...filters, limit: 10_000, cursor: undefined })
          : await motionTasks.list({ ...filters, limit: limit ?? 50 });
        const tasks = wantedPriority
          ? page.tasks.filter(task => task.priority === wantedPriority)
          : page.tasks;
        const shown = wantedPriority ? tasks.slice(0, limit ?? 50) : tasks;
        return {
          tasks: shown.map(summarizeTask),
          count: shown.length,
          total: wantedPriority ? tasks.length : page.total,
          ...(page.nextCursor && !wantedPriority ? { nextCursor: page.nextCursor } : {}),
        };
      }),

    getTask: ({ taskId }) => answer('get the task', async () => describeTask(await motionTasks.get(taskId))),

    createTask: request =>
      answer('create the task', async () => summarizeTask(await taskCommands.createTask(request))),

    updateTask: request =>
      answer('update the task', async () => summarizeTask(await motionTasks.update(request))),

    completeTask: ({ taskId }) =>
      answer('complete the task', async () => summarizeTask(await motionTasks.complete(taskId))),

    moveTask: ({ taskId, targetProjectId, targetWorkspaceId, assigneeId }) =>
      answer('move the task', async () => {
        if (targetProjectId === undefined && !targetWorkspaceId) {
          throw new Error('Name a targetProjectId or a targetWorkspaceId');
        }
        return summarizeTask(
          await motionTasks.move({ taskId, projectId: targetProjectId, workspaceId: targetWorkspaceId, assigneeId })
        );
      }),

    deleteTask: ({ taskId }) =>
      answer('delete the task', async () => {
        await motionTasks.remove(taskId);
        return { deleted: taskId };
      }),

    unassignTask: ({ taskId }) =>
      answer('unassign the task', async () => {
        await motionTasks.unassign(taskId);
        return { unassigned: taskId };
      }),

    batchCreateTasks: request => answer('create the tasks', () => taskCommands.batchCreateTasks(request)),

    searchTasks: request =>
      answer('search saved tasks', async () => {
        const tasks = await taskQueries.searchTasks(request);
        return { tasks, count: tasks.length };
      }),

    enrichTask: request => answer('enrich the task', () => taskCommands.enrichTask(request)),

    analyzeTask: request => answer('analyze the task', () => taskCommands.analyzeTask(request)),
  };
}
