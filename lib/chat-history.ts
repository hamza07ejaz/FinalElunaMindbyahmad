/**
 * Reading a conversation a page at a time.
 *
 * A chat is read newest-first, because the newest messages are the ones the
 * student wants in front of them, and handed to the page oldest-first, because
 * that is the order a conversation is read in. Paging is keyset rather than
 * offset: an OFFSET grows more expensive the further back you go and can skip
 * or repeat a row if something is inserted while you page, which in a live
 * conversation it is.
 */

/** How many messages one page holds. */
export const PAGE_SIZE = 30;

/** The most a caller may ask for in one page, whatever it puts in the query. */
export const MAX_PAGE_SIZE = 100;

export type Mark = { created_at: string; id: string };

/**
 * A position in the conversation, as one opaque string.
 *
 * Opaque so the client has nothing to get wrong and nothing to tamper with
 * usefully: both halves are checked on the way back in, and anything that did
 * not come from here is treated as "start from the newest".
 */
export function encodeCursor(mark: Mark): string {
  return `${mark.created_at}|${mark.id}`;
}

/** A message identifier: a Postgres uuid, and nothing else. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A timestamp as Postgres hands one back: a date, a time, optional fractional
 * seconds, and an optional zone. Deliberately stricter than Date.parse, which
 * accepts a great deal of prose and would let filter syntax through.
 */
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:?\d{2})?$/;

/**
 * Read a cursor back, or decide it is not one.
 *
 * Both halves end up spliced into a PostgREST filter by olderThan below, and
 * both arrive in a query string, so both are checked for shape here. A comma
 * or a bracket getting through would close that filter's `and(...)` group and
 * let the caller append conditions of its own. Validating the shape rather
 * than escaping the value means there is no quoting rule to get wrong later.
 *
 * Anything unrecognised is treated as "no cursor" — the newest page — because
 * a stale or mangled cursor should show the student their conversation, not an
 * error.
 */
export function decodeCursor(cursor: string | null | undefined): Mark | null {
  if (!cursor) return null;
  const at = cursor.indexOf("|");
  if (at <= 0) return null;
  const created_at = cursor.slice(0, at);
  const id = cursor.slice(at + 1);
  if (!TIMESTAMP.test(created_at)) return null;
  if (!UUID.test(id)) return null;
  return { created_at, id };
}

/**
 * The filter for "strictly older than this position".
 *
 * Two messages can share a timestamp — a question and its answer saved in the
 * same moment, or a seeded conversation — and ordering by time alone would
 * then either repeat a message at the page boundary or lose one. Comparing the
 * identifier as well makes the order total, so every message appears exactly
 * once however the pages fall.
 */
export function olderThan(mark: Mark): string {
  return `created_at.lt.${mark.created_at},and(created_at.eq.${mark.created_at},id.lt.${mark.id})`;
}

/** Clamp a page size that arrived from a query string. */
export function pageSize(raw: string | null): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return PAGE_SIZE;
  return Math.min(Math.floor(n), MAX_PAGE_SIZE);
}

/**
 * Turn the rows that came back into a page.
 *
 * `fetched` is newest-first and holds up to `limit + 1` rows: the extra one is
 * how we know whether anything older exists without counting the table.
 */
export function pageOf<T extends Mark>(
  fetched: T[],
  limit: number,
): { messages: T[]; nextCursor: string | null; hasMore: boolean } {
  const hasMore = fetched.length > limit;
  const kept = hasMore ? fetched.slice(0, limit) : fetched;
  const oldestKept = kept[kept.length - 1];

  return {
    // Reversed, not re-sorted: the rows arrived in order and a copy is cheaper
    // than a comparison per row.
    messages: [...kept].reverse(),
    nextCursor: hasMore && oldestKept ? encodeCursor(oldestKept) : null,
    hasMore,
  };
}
