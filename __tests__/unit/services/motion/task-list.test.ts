import { describe, expect, it } from '@jest/globals';
import { pageOfTasks, taskStatusCategory } from '../../../../src/services/motion/task-list';
import type { MotionTask } from '../../../../src/types/motion-api';

const taskIn = (id: string, name: string, isResolvedStatus = false) =>
  ({ id, status: { name, isDefaultStatus: false, isResolvedStatus } }) as unknown as MotionTask;

describe('taskStatusCategory', () => {
  it('groups each workspace status into a broad category', () => {
    expect(taskStatusCategory(taskIn('a', 'Todo'))).toBe('TODO');
    expect(taskStatusCategory(taskIn('b', 'Backlog'))).toBe('TODO');
    expect(taskStatusCategory(taskIn('c', 'In Progress'))).toBe('IN_PROGRESS');
    expect(taskStatusCategory(taskIn('d', 'Completed', true))).toBe('COMPLETED');
    expect(taskStatusCategory(taskIn('e', 'Canceled'))).toBe('CANCELLED');
    expect(taskStatusCategory(taskIn('f', 'Cancelled'))).toBe('CANCELLED');
  });
});

describe('pageOfTasks', () => {
  const tasks = ['1', '2', '3', '4', '5'].map(id => taskIn(id, 'Todo'));

  it('returns the first page and a cursor to the next', () => {
    const page = pageOfTasks(tasks, 2);
    expect(page.tasks.map(t => t.id)).toEqual(['1', '2']);
    expect(page.nextCursor).toBe('2');
  });

  it('continues from a cursor and stops on the last page', () => {
    expect(pageOfTasks(tasks, 2, '2').tasks.map(t => t.id)).toEqual(['3', '4']);
    const last = pageOfTasks(tasks, 2, '4');
    expect(last.tasks.map(t => t.id)).toEqual(['5']);
    expect(last.nextCursor).toBeUndefined();
  });

  it('returns everything when no limit is given', () => {
    expect(pageOfTasks(tasks).tasks).toHaveLength(5);
  });
});
