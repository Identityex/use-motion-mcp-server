// Checks which tasks the new task watch reports, and when it saves its watermark.

import { describe, expect, it } from '@jest/globals';
import {
  findNewTasks,
  formatNewTaskNotice,
  NewTaskNotice,
  runNewTaskWatch,
  staleOwnTaskRecords,
  TaskWatchState,
} from '../../../../src/app/task-watch/new-task-watch';
import type { MotionTaskInfo } from '../../../../src/services/motion/api/types';
import { createMemoryOwnTaskLedger } from '../../../../src/services/task-watch/own-task-ledger';
import { createMemoryStateStore } from '../../../../src/services/task-watch/watch-state-stores';

const minutes = (n: number) => n * 60 * 1000;
const NOW = new Date('2026-12-13T20:00:00.000Z');
const ago = (n: number) => new Date(NOW.getTime() - minutes(n)).toISOString();

const task = (id: string, createdTime: string, extra: Partial<MotionTaskInfo> = {}): MotionTaskInfo =>
  ({
    id,
    name: `Task ${id}`,
    description: '',
    deadlineType: 'SOFT',
    parentRecurringTaskId: null,
    completed: false,
    creator: { id: 'u1', email: 'owner@example.com' },
    workspace: { id: 'w1', name: 'My Tasks', teamId: null, type: 'individual', labels: [], statuses: [] },
    project: { id: 'p1', name: 'Personal', description: '', workspaceId: 'w1' },
    status: { name: 'Todo', isDefaultStatus: true, isResolvedStatus: false },
    priority: 'MEDIUM',
    labels: [],
    assignees: [],
    createdTime,
    schedulingIssue: false,
    ...extra,
  }) as MotionTaskInfo;

const lastCheck = (minutesAgo: number, recentTaskIds: string[] = []): TaskWatchState => ({
  checkedAt: ago(minutesAgo),
  recentTaskIds,
});

describe('findNewTasks', () => {
  it('reports nothing on the first check and records a starting point', () => {
    const { newTasks, nextState } = findNewTasks([task('a', ago(1)), task('b', ago(600))], undefined, NOW);
    expect(newTasks).toEqual([]);
    expect(nextState).toEqual({ checkedAt: NOW.toISOString(), recentTaskIds: ['a'] });
  });

  it('reports tasks created since the last check, oldest first', () => {
    const tasks = [task('new2', ago(1)), task('old', ago(120)), task('new1', ago(4))];
    const { newTasks } = findNewTasks(tasks, lastCheck(5), NOW);
    expect(newTasks.map(t => t.id)).toEqual(['new1', 'new2']);
  });

  it('re-reads the overlap window but never reports a task twice', () => {
    // Created 12 minutes ago, after a check 15 minutes ago, and already reported by the check 5 minutes ago.
    const tasks = [task('seen', ago(12)), task('fresh', ago(2))];
    const { newTasks } = findNewTasks(tasks, lastCheck(5, ['seen']), NOW);
    expect(newTasks.map(t => t.id)).toEqual(['fresh']);
  });

  it('catches a task that showed up late, inside the overlap window', () => {
    const { newTasks } = findNewTasks([task('late', ago(8))], lastCheck(5), NOW);
    expect(newTasks.map(t => t.id)).toEqual(['late']);
  });

  it('leaves out tasks that are already completed', () => {
    const { newTasks } = findNewTasks([task('done', ago(1), { completed: true })], lastCheck(5), NOW);
    expect(newTasks).toEqual([]);
  });

  it('leaves out occurrences Motion generates for a recurring task', () => {
    const { newTasks } = findNewTasks([task('weekly', ago(1), { parentRecurringTaskId: 'r1' })], lastCheck(5), NOW);
    expect(newTasks).toEqual([]);
  });

  it('remembers every task inside the overlap window for the next check', () => {
    const { nextState } = findNewTasks([task('a', ago(3)), task('b', ago(9)), task('c', ago(30))], lastCheck(5), NOW);
    expect(nextState.recentTaskIds).toEqual(['a', 'b']);
  });
});

describe('runNewTaskWatch', () => {
  it('sends new tasks to the notifier and then saves the watermark', async () => {
    const store = createMemoryStateStore(lastCheck(5));
    const sent: Array<{ tasks: readonly NewTaskNotice[]; since: string }> = [];
    const result = await runNewTaskWatch({
      listTasks: async () => [task('a', ago(1))],
      store,
      notify: async (tasks, since) => {
        sent.push({ tasks, since });
      },
      now: () => NOW,
    });

    expect(result).toEqual({ firstCheck: false, newTaskCount: 1, skippedOwnTaskCount: 0, checkedAt: NOW.toISOString() });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.since).toBe(ago(5));
    expect(sent[0]!.tasks[0]).toMatchObject({ id: 'a', name: 'Task a', projectName: 'Personal', workspaceName: 'My Tasks' });
    expect(store.current()?.checkedAt).toBe(NOW.toISOString());
  });

  it('does not call the notifier when nothing is new', async () => {
    let calls = 0;
    await runNewTaskWatch({
      listTasks: async () => [task('old', ago(60))],
      store: createMemoryStateStore(lastCheck(5)),
      notify: async () => {
        calls += 1;
      },
      now: () => NOW,
    });
    expect(calls).toBe(0);
  });

  it('keeps the old watermark when the notifier fails, so the next check retries', async () => {
    const previous = lastCheck(5);
    const store = createMemoryStateStore(previous);
    await expect(
      runNewTaskWatch({
        listTasks: async () => [task('a', ago(1))],
        store,
        notify: async () => {
          throw new Error('rate limited');
        },
        now: () => NOW,
      })
    ).rejects.toThrow('rate limited');
    expect(store.current()).toEqual(previous);
  });
});

describe('runNewTaskWatch with tasks Claude created', () => {
  it('skips tasks Claude created and clears their records', async () => {
    const ownTasks = createMemoryOwnTaskLedger();
    await ownTasks.remember('mine');
    const sent: string[][] = [];
    const result = await runNewTaskWatch({
      listTasks: async () => [task('mine', ago(1)), task('theirs', ago(2))],
      store: createMemoryStateStore(lastCheck(5)),
      notify: async tasks => {
        sent.push(tasks.map(t => t.id));
      },
      ownTasks,
      now: () => NOW,
    });

    expect(sent).toEqual([['theirs']]);
    expect(result).toMatchObject({ newTaskCount: 1, skippedOwnTaskCount: 1 });
    expect((await ownTasks.recall()).has('mine')).toBe(false);
  });

  it('does not wake anyone when every new task is Claude\'s own', async () => {
    const ownTasks = createMemoryOwnTaskLedger();
    await ownTasks.remember('mine');
    let calls = 0;
    await runNewTaskWatch({
      listTasks: async () => [task('mine', ago(1))],
      store: createMemoryStateStore(lastCheck(5)),
      notify: async () => {
        calls += 1;
      },
      ownTasks,
      now: () => NOW,
    });
    expect(calls).toBe(0);
  });

  it('keeps records when the notifier fails, so the retry still skips them', async () => {
    const ownTasks = createMemoryOwnTaskLedger();
    await ownTasks.remember('mine');
    await expect(
      runNewTaskWatch({
        listTasks: async () => [task('mine', ago(1)), task('theirs', ago(2))],
        store: createMemoryStateStore(lastCheck(5)),
        notify: async () => {
          throw new Error('rate limited');
        },
        ownTasks,
        now: () => NOW,
      })
    ).rejects.toThrow('rate limited');
    expect((await ownTasks.recall()).has('mine')).toBe(true);
  });
});

describe('staleOwnTaskRecords', () => {
  it('drops skipped tasks and records older than a day', () => {
    const records = new Map([
      ['skipped', ago(1)],
      ['old', ago(25 * 60)],
      ['pending', ago(1)],
    ]);
    expect(staleOwnTaskRecords(records, ['skipped'], NOW).sort()).toEqual(['old', 'skipped']);
  });
});

describe('formatNewTaskNotice', () => {
  const notice = (id: string, extra: Partial<NewTaskNotice> = {}): NewTaskNotice => ({
    id,
    name: `Task ${id}`,
    createdTime: ago(1),
    ...extra,
  });

  it('lists each task with its project, due date and id', () => {
    const text = formatNewTaskNotice(
      [notice('a', { projectName: 'TiltRips', dueDate: '2026-12-15T22:00:00.000Z', priority: 'ASAP' })],
      ago(5)
    );
    expect(text).toContain('1 new Motion task created since');
    expect(text).toContain('- Task a (project TiltRips');
    expect(text).toContain('due 2026-12-15T22:00:00.000Z');
    expect(text).toContain('id a');
  });

  it('says when a task has no project or due date', () => {
    expect(formatNewTaskNotice([notice('a')], ago(5))).toContain('no project, no due date');
  });

  it('lists at most 25 tasks and counts the rest', () => {
    const text = formatNewTaskNotice(
      Array.from({ length: 30 }, (_, i) => notice(String(i))),
      ago(5)
    );
    expect(text.split('\n').filter(line => line.startsWith('- '))).toHaveLength(25);
    expect(text).toContain('...and 5 more');
  });
});
