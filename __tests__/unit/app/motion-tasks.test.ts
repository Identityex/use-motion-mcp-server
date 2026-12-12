// Checks what the task module sends to Motion for each kind of request.

import { describe, expect, it } from '@jest/globals';
import { createMotionTasks } from '../../../src/app/tasks/motion-tasks';
import { createMotionDirectory } from '../../../src/app/workspace/motion-directory';
import type { MotionApi } from '../../../src/services/motion/api/motion-api';
import type { MotionTaskFields, MotionTaskInfo, MotionWorkspaceInfo } from '../../../src/services/motion/api/types';

const statuses = (names: Array<[string, boolean?, boolean?]>) =>
  names.map(([name, isDefaultStatus = false, isResolvedStatus = false]) => ({ name, isDefaultStatus, isResolvedStatus }));

const home: MotionWorkspaceInfo = {
  id: 'w-home',
  name: 'My Tasks',
  teamId: null,
  type: 'individual',
  labels: [],
  statuses: statuses([['Backlog'], ['Todo', true], ['Not Started'], ['Completed', false, true], ['Canceled']]),
};
const studio: MotionWorkspaceInfo = {
  id: 'w-studio',
  name: 'Studio',
  teamId: 't1',
  type: 'team',
  labels: [],
  statuses: statuses([['Todo', true], ['In Progress'], ['Completed', false, true], ['Cancelled']]),
};

function taskIn(workspace: MotionWorkspaceInfo, overrides: Partial<MotionTaskInfo> = {}): MotionTaskInfo {
  return {
    id: 't1',
    name: 'Personal Taxes',
    description: '',
    deadlineType: 'SOFT',
    parentRecurringTaskId: null,
    completed: false,
    creator: { id: 'me', email: 'me@example.com' },
    workspace,
    status: workspace.statuses.find(status => status.isDefaultStatus)!,
    priority: 'ASAP',
    labels: [],
    assignees: [],
    createdTime: '2025-11-04T00:00:00Z',
    schedulingIssue: false,
    ...overrides,
  };
}

function fakeApi(task: MotionTaskInfo) {
  const calls: Array<{ call: string; args: unknown[] }> = [];
  const record = <T>(call: string, result: (...args: any[]) => T) => (...args: unknown[]) => {
    calls.push({ call, args });
    return Promise.resolve(result(...args));
  };
  const projects: Record<string, { id: string; workspaceId: string }> = {
    'p-home': { id: 'p-home', workspaceId: 'w-home' },
    'p-studio': { id: 'p-studio', workspaceId: 'w-studio' },
  };
  const api = {
    workspaces: { list: record('workspaces.list', () => [home, studio]) },
    projects: { get: record('projects.get', (id: string) => projects[id]) },
    users: { me: record('users.me', () => ({ id: 'me', email: 'me@example.com' })) },
    tasks: {
      list: record('tasks.list', () => [
        taskIn(studio, { id: 'a', status: studio.statuses[1]! }),
        taskIn(studio, { id: 'b', status: studio.statuses[2]! }),
        taskIn(home, { id: 'c', status: home.statuses[0]! }),
      ]),
      get: record('tasks.get', () => task),
      create: record('tasks.create', (fields: MotionTaskFields) => ({ ...task, name: fields.name })),
      update: record('tasks.update', (_id: string, fields: MotionTaskFields) => ({ ...task, name: fields.name })),
      moveToWorkspace: record('tasks.moveToWorkspace', (_id: string, workspaceId: string) =>
        taskIn(workspaceId === 'w-home' ? home : studio)
      ),
      remove: record('tasks.remove', () => undefined),
      unassign: record('tasks.unassign', () => undefined),
    },
  } as unknown as MotionApi;
  const motionTasks = createMotionTasks({ api, directory: createMotionDirectory({ api }) });
  const sent = (call: string) => calls.filter(entry => entry.call === call).map(entry => entry.args);
  return { motionTasks, sent };
}

describe('creating a task', () => {
  it("uses the project's workspace, the workspace's own status name and Motion's priority, and assigns it to the owner", async () => {
    const { motionTasks, sent } = fakeApi(taskIn(home));
    await motionTasks.create({ name: 'Draft launch post', projectId: 'p-studio', status: 'IN_PROGRESS', priority: 'URGENT' });
    expect(sent('tasks.create')).toEqual([
      [
        {
          name: 'Draft launch post',
          workspaceId: 'w-studio',
          projectId: 'p-studio',
          status: 'In Progress',
          priority: 'ASAP',
          assigneeId: 'me',
        },
      ],
    ]);
  });

  it('leaves the assignee out when asked to', async () => {
    const { motionTasks, sent } = fakeApi(taskIn(home));
    await motionTasks.create({ name: 'Loose end', workspaceId: 'w-home', unassigned: true });
    expect(sent('tasks.create')[0]![0]).toEqual({ name: 'Loose end', workspaceId: 'w-home' });
  });

  it('explains a status the workspace does not have', async () => {
    const { motionTasks } = fakeApi(taskIn(home));
    await expect(motionTasks.create({ name: 'X', workspaceId: 'w-home', status: 'IN_PROGRESS' })).rejects.toThrow(
      'Its statuses are: Backlog, Todo, Not Started, Completed, Canceled'
    );
  });
});

describe('updating a task', () => {
  it('sends the current name, workspace and status with the change, so nothing resets', async () => {
    const current = taskIn(studio, { status: studio.statuses[1]! });
    const { motionTasks, sent } = fakeApi(current);
    await motionTasks.update({ taskId: 't1', priority: 'MEDIUM' });
    expect(sent('tasks.update')).toEqual([
      ['t1', { name: 'Personal Taxes', workspaceId: 'w-studio', status: 'In Progress', priority: 'MEDIUM' }],
    ]);
  });

  it('moves the task to the workspace of a project in another workspace, then sets the project', async () => {
    const { motionTasks, sent } = fakeApi(taskIn(studio));
    await motionTasks.update({ taskId: 't1', projectId: 'p-home', name: 'Waiting on the accountant' });
    expect(sent('tasks.moveToWorkspace')).toEqual([['t1', 'w-home', undefined]]);
    expect(sent('tasks.update')).toEqual([
      [
        't1',
        { name: 'Waiting on the accountant', workspaceId: 'w-home', status: 'Todo', projectId: 'p-home' },
      ],
    ]);
  });

  it("completes a task with the workspace's resolved status", async () => {
    const { motionTasks, sent } = fakeApi(taskIn(home));
    await motionTasks.complete('t1');
    expect(sent('tasks.update')[0]![1]).toMatchObject({ status: 'Completed' });
  });
});

describe('listing tasks', () => {
  it('asks Motion for every status and filters by broad status', async () => {
    const { motionTasks, sent } = fakeApi(taskIn(home));
    const todo = await motionTasks.list({ status: 'TODO' });
    expect(sent('tasks.list')[0]![0]).toMatchObject({ includeAllStatuses: true });
    expect(todo.tasks.map(task => task.id)).toEqual(['c']);
    const exact = await motionTasks.list({ status: 'completed' });
    expect(exact.tasks.map(task => task.id)).toEqual(['b']);
  });

  it('pages with limit and cursor', async () => {
    const { motionTasks } = fakeApi(taskIn(home));
    const first = await motionTasks.list({ limit: 2 });
    expect(first).toMatchObject({ total: 3, nextCursor: '2' });
    const second = await motionTasks.list({ limit: 2, cursor: first.nextCursor });
    expect(second.tasks.map(task => task.id)).toEqual(['c']);
  });
});
