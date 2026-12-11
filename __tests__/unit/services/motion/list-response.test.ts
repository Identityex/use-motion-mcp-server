import { describe, expect, it } from '@jest/globals';
import { collectMotionList, readMotionListPage } from '../../../../src/services/motion/list-response';

describe('readMotionListPage', () => {
  it('reads a wrapped page and its cursor', () => {
    const page = readMotionListPage<{ id: string }>(
      { workspaces: [{ id: 'w1' }], meta: { nextCursor: 'c2', pageSize: 1 } },
      'workspaces'
    );
    expect(page).toEqual({ items: [{ id: 'w1' }], nextCursor: 'c2' });
  });

  it('treats a missing or empty cursor as the last page', () => {
    expect(readMotionListPage({ tasks: [], meta: { pageSize: 0 } }, 'tasks')).toEqual({ items: [] });
    expect(readMotionListPage({ tasks: [], meta: { nextCursor: '' } }, 'tasks')).toEqual({ items: [] });
  });

  it('accepts a bare array', () => {
    expect(readMotionListPage([{ id: 's1' }], 'statuses')).toEqual({ items: [{ id: 's1' }] });
  });

  it('fails loudly on an unexpected shape', () => {
    expect(() => readMotionListPage({ data: [] }, 'projects')).toThrow('"projects"');
    expect(() => readMotionListPage(null, 'projects')).toThrow();
  });
});

describe('collectMotionList', () => {
  it('follows the cursor across pages', async () => {
    const pages: Record<string, unknown> = {
      first: { users: [{ id: 'u1' }], meta: { nextCursor: 'second' } },
      second: { users: [{ id: 'u2' }], meta: {} },
    };
    const seen: Array<string | undefined> = [];
    const users = await collectMotionList<{ id: string }>(async cursor => {
      seen.push(cursor);
      return pages[cursor ?? 'first'];
    }, 'users');
    expect(users.map(u => u.id)).toEqual(['u1', 'u2']);
    expect(seen).toEqual([undefined, 'second']);
  });

  it('stops when the cursor repeats or the page limit is reached', async () => {
    let calls = 0;
    const repeating = async () => {
      calls++;
      return { tasks: [{ id: String(calls) }], meta: { nextCursor: 'same' } };
    };
    expect(await collectMotionList(repeating, 'tasks')).toHaveLength(2);

    calls = 0;
    const endless = async () => {
      calls++;
      return { tasks: [{ id: String(calls) }], meta: { nextCursor: `c${calls}` } };
    };
    expect(await collectMotionList(endless, 'tasks', 3)).toHaveLength(3);
  });
});
