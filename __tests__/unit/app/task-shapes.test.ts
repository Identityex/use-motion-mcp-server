import { describe, expect, it } from '@jest/globals';
import { statusCategoryOf, statusNameFor, summarizeTask, toMotionPriority } from '../../../src/app/tasks/task-shapes';
import type { MotionTaskInfo } from '../../../src/services/motion/api/types';

const workspace = {
  name: 'IDX Studios',
  statuses: [
    { name: 'Backlog', isDefaultStatus: false, isResolvedStatus: false },
    { name: 'On Hold', isDefaultStatus: false, isResolvedStatus: false },
    { name: 'Todo', isDefaultStatus: true, isResolvedStatus: false },
    { name: 'In Progress', isDefaultStatus: false, isResolvedStatus: false },
    { name: 'Completed', isDefaultStatus: false, isResolvedStatus: true },
    { name: 'Canceled', isDefaultStatus: false, isResolvedStatus: false },
  ],
};

describe('statusNameFor', () => {
  it('maps broad statuses to the workspace names', () => {
    expect(statusNameFor('TODO', workspace)).toBe('Todo');
    expect(statusNameFor('in progress', workspace)).toBe('In Progress');
    expect(statusNameFor('COMPLETED', workspace)).toBe('Completed');
    expect(statusNameFor('CANCELLED', workspace)).toBe('Canceled');
  });

  it('accepts the workspace’s own names in any case', () => {
    expect(statusNameFor('on hold', workspace)).toBe('On Hold');
  });
});

describe('statusCategoryOf', () => {
  it('groups waiting statuses with TODO', () => {
    expect(statusCategoryOf(workspace.statuses[0]!)).toBe('TODO');
    expect(statusCategoryOf(workspace.statuses[1]!)).toBe('TODO');
  });
});

describe('toMotionPriority', () => {
  it('treats URGENT as ASAP', () => {
    expect(toMotionPriority('URGENT')).toBe('ASAP');
    expect(toMotionPriority('LOW')).toBe('LOW');
  });
});

describe('summarizeTask', () => {
  it('keeps the workspace and project to an id and name', () => {
    const summary = summarizeTask({
      id: 't1',
      name: 'Put Out Garbage',
      description: '',
      deadlineType: 'SOFT',
      parentRecurringTaskId: 'r1',
      completed: false,
      creator: { id: 'me', email: 'me@example.com' },
      workspace: { id: 'w1', name: 'IDX Studios', teamId: 't', type: 'team', labels: [], statuses: workspace.statuses },
      project: null,
      status: workspace.statuses[2]!,
      priority: 'HIGH',
      labels: [{ name: 'Chore' }],
      assignees: [{ id: 'me', name: 'Owner', email: 'me@example.com' }],
      createdTime: '2026-09-11T04:30:37Z',
      schedulingIssue: false,
    } as MotionTaskInfo);
    expect(summary).toMatchObject({
      workspace: { id: 'w1', name: 'IDX Studios' },
      labels: ['Chore'],
      assignees: ['Owner'],
      recurring: true,
      statusCategory: 'TODO',
    });
  });
});
