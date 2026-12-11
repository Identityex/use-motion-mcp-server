// Motion's list endpoints wrap their results and page them with a cursor:
//   GET /workspaces -> { workspaces: [...], meta: { nextCursor?, pageSize } }
//   GET /projects   -> { projects: [...],   meta: { ... } }
//   GET /tasks      -> { tasks: [...],      meta: { ... } }
//   GET /users      -> { users: [...],      meta: { ... } }
// A few endpoints (such as /statuses) answer with a bare array instead.

export interface MotionListPage<T> {
  items: T[];
  nextCursor?: string;
}

/**
 * Reads one page of a Motion list response, whichever of the two shapes it has.
 * Throws when the body holds neither, so a changed API fails loudly instead of
 * surfacing as an empty list.
 */
export function readMotionListPage<T>(body: unknown, itemsKey: string): MotionListPage<T> {
  if (Array.isArray(body)) {
    return { items: body as T[] };
  }

  if (body !== null && typeof body === 'object') {
    const wrapped = body as Record<string, unknown>;
    const items = wrapped[itemsKey];
    if (Array.isArray(items)) {
      const meta = wrapped['meta'] as { nextCursor?: unknown } | undefined;
      const nextCursor = typeof meta?.nextCursor === 'string' && meta.nextCursor !== '' ? meta.nextCursor : undefined;
      return nextCursor ? { items: items as T[], nextCursor } : { items: items as T[] };
    }
  }

  throw new Error(`Unexpected Motion list response: expected an array or an object with "${itemsKey}"`);
}

/**
 * Follows Motion's cursor until the last page, or until maxPages pages have been
 * read so a runaway cursor can't loop forever.
 */
export async function collectMotionList<T>(
  fetchPage: (cursor?: string) => Promise<unknown>,
  itemsKey: string,
  maxPages = 25
): Promise<T[]> {
  const collected: T[] = [];
  let cursor: string | undefined;

  for (let page = 0; page < maxPages; page++) {
    const { items, nextCursor } = readMotionListPage<T>(await fetchPage(cursor), itemsKey);
    collected.push(...items);
    if (!nextCursor || nextCursor === cursor) {
      break;
    }
    cursor = nextCursor;
  }

  return collected;
}
