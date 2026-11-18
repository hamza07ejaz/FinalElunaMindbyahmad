import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeCursor, encodeCursor, olderThan, pageOf } from "../lib/chat-history";

/**
 * Paging a conversation.
 *
 * A chat used to arrive as one request for up to five hundred messages, every
 * one of them parsed and put in the document before the page could be used. A
 * student who has been talking to it all term pays that cost on every open.
 *
 * Messages are read newest-first, because the newest are the ones wanted on
 * screen, and handed to the page oldest-first, because that is the order a
 * conversation is read in. One row more than the page size is fetched so
 * "is there more?" needs no second query.
 */

/*
 * Fixtures shaped like the real rows: a uuid identifier and a full timestamp.
 * A cursor is validated on the way back in, so a test built on ids like "4"
 * would pass against code that no longer works on real data.
 */
const id = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`;
const at = (day: number) => `2026-01-${String(day).padStart(2, "0")}T10:00:00.000Z`;
const row = (n: number) => ({ id: id(n), created_at: at(n), content: "hi", role: "user" });

test("a full page reports that there is more to come", () => {
  const page = pageOf([row(5), row(4), row(3)], 2);

  assert.equal(page.hasMore, true);
  assert.equal(page.messages.length, 2);
});

test("a page is handed over oldest-first, the way it is read", () => {
  const page = pageOf([row(5), row(4), row(3)], 2);

  assert.deepEqual(page.messages.map((m) => m.id), [id(4), id(5)]);
});

test("the cursor points at the oldest message on the page", () => {
  const page = pageOf([row(5), row(4), row(3)], 2);

  assert.deepEqual(decodeCursor(page.nextCursor), { created_at: at(4), id: id(4) });
});

test("the last page reports no more and offers no cursor", () => {
  const page = pageOf([row(2), row(1)], 30);

  assert.equal(page.hasMore, false);
  assert.equal(page.nextCursor, null);
  assert.deepEqual(page.messages.map((m) => m.id), [id(1), id(2)]);
});

test("an empty conversation is a page with nothing in it", () => {
  const page = pageOf([], 30);

  assert.deepEqual(page.messages, []);
  assert.equal(page.hasMore, false);
  assert.equal(page.nextCursor, null);
});

test("a cursor survives the round trip", () => {
  const mark = { id: id(7), created_at: at(7) };

  assert.deepEqual(decodeCursor(encodeCursor(mark)), mark);
});

test("a cursor that did not come from us is ignored, not an error", () => {
  for (const junk of [null, "", "nonsense", "|", "a|", "|b"]) {
    assert.equal(decodeCursor(junk), null, `decoded ${JSON.stringify(junk)}`);
  }
});

/**
 * The cursor arrives in a query string, so both halves are attacker-controlled,
 * and both are spliced into a PostgREST filter expression by olderThan. A
 * bracket or a comma in either one would close the `and(...)` group early and
 * add conditions of the caller's choosing.
 *
 * The chat is ownership-checked and scoped by chat_id separately, so this does
 * not reach another student's conversation today — but the filter is one edit
 * away from being reused somewhere that is not scoped, and a cursor that did
 * not come from us has no business being trusted at all. Both halves are
 * therefore checked for shape, not escaped.
 */
test("a cursor carrying filter syntax is refused", () => {
  const attacks = [
    "2026-01-04T10:00:00.000Z|abc),or(role.eq.assistant",
    "2026-01-04T10:00:00.000Z|abc,created_at.gt.2000-01-01",
    "2026-01-04T10:00:00.000Z|*",
    "2026-01-04T10:00:00.000Z|../../etc",
    "2026-01-04T10:00:00.000Z or(x.eq.1)|11111111-1111-4111-8111-111111111111",
    "not-a-date|11111111-1111-4111-8111-111111111111",
  ];

  for (const attack of attacks) {
    assert.equal(decodeCursor(attack), null, `accepted ${JSON.stringify(attack)}`);
  }
});

test("a cursor made from a real message is still accepted", () => {
  const real = encodeCursor({ created_at: "2026-01-04T10:00:00.000Z", id: "11111111-1111-4111-8111-111111111111" });

  assert.deepEqual(decodeCursor(real), {
    created_at: "2026-01-04T10:00:00.000Z",
    id: "11111111-1111-4111-8111-111111111111",
  });
});

test("a timestamp as Postgres writes it is accepted", () => {
  // Supabase returns microseconds and a +00:00 offset, not always a trailing Z.
  const pg = "2026-01-04T10:00:00.123456+00:00";

  assert.deepEqual(decodeCursor(`${pg}|11111111-1111-4111-8111-111111111111`)?.created_at, pg);
});

/**
 * Two messages can share a timestamp, so asking only for "older than this
 * time" would either repeat one or skip one. The identifier breaks the tie.
 */
test("paging older than a cursor breaks ties on the identifier", () => {
  const filter = olderThan({ id: id(4), created_at: at(4) });

  assert.ok(filter.includes(`created_at.lt.${at(4)}`), filter);
  assert.ok(filter.includes(`created_at.eq.${at(4)}`), filter);
  assert.ok(filter.includes(`id.lt.${id(4)}`), filter);
});
