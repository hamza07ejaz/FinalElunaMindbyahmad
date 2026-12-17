import { test } from "node:test";
import assert from "node:assert/strict";
import { headingId, readingTime, tableOfContents } from "../lib/toc";

/**
 * The index down the side of a post, built from its own headings.
 *
 * It has to agree exactly with the ids the renderer puts on those headings, or
 * every entry is a link to nowhere. Both come from headingId for that reason,
 * and the duplicate handling has to match too: a post with two sections called
 * "Summary" must get the same second id in the list as it does in the article.
 */

test("a heading becomes a readable id", () => {
  assert.equal(headingId("The method that works", new Set()), "the-method-that-works");
});

test("formatting inside a heading does not reach the id", () => {
  assert.equal(headingId("The **core** idea", new Set()), "the-core-idea");
  assert.equal(headingId("Use `recall`, not re-reading", new Set()), "use-recall-not-re-reading");
});

test("a repeated heading gets a distinct id", () => {
  const used = new Set<string>();

  assert.equal(headingId("Summary", used), "summary");
  assert.equal(headingId("Summary", used), "summary-2");
  assert.equal(headingId("Summary", used), "summary-3");
});

test("a heading with no letters still gets an id", () => {
  const id = headingId("فہرست", new Set());

  assert.ok(id.length > 0, "empty id");
  assert.match(id, /^[a-z0-9-]+$/, id);
});

test("the contents list carries the headings in the order they appear", () => {
  const toc = tableOfContents("## First\n\nbody\n\n## Second\n\nbody\n\n### Nested");

  assert.deepEqual(toc.map((h) => h.text), ["First", "Second", "Nested"]);
});

test("each entry links to the id its heading actually has", () => {
  const markdown = "## Summary\n\none\n\n## Summary\n\ntwo";

  const toc = tableOfContents(markdown);

  assert.deepEqual(toc.map((h) => h.id), ["summary", "summary-2"]);
});

test("the contents list records how deep each heading is", () => {
  const toc = tableOfContents("# Top\n\n## Middle\n\n### Deep");

  assert.deepEqual(toc.map((h) => h.level), [1, 2, 3]);
});

test("a heading inside a code block is not a heading", () => {
  // A shell comment and a markdown heading look identical, and a post about
  // the command line is full of them.
  const toc = tableOfContents("## Real\n\n```bash\n# not a heading\n## also not\n```\n\n## Also real");

  assert.deepEqual(toc.map((h) => h.text), ["Real", "Also real"]);
});

test("a post with no headings has no contents list", () => {
  assert.deepEqual(tableOfContents("Just a paragraph.\n\nAnd another."), []);
});

/**
 * Reading time, as the figure shown on a card.
 *
 * Rounded up and never zero: "0 min read" is worse than useless, and a reader
 * deciding whether to open something wants an honest floor.
 */
test("a short post still reports at least a minute", () => {
  assert.equal(readingTime("Three words here"), 1);
});

test("reading time grows with the length of the post", () => {
  const words = "word ".repeat(2000);

  const minutes = readingTime(words);

  assert.ok(minutes >= 8 && minutes <= 12, `2000 words reported as ${minutes} minutes`);
});

test("code and formatting do not inflate the estimate", () => {
  const prose = "word ".repeat(400);
  const withFences = prose + "\n\n```js\n" + "const x = 1;\n".repeat(200) + "```\n";

  // A long code block should not read as if it were four times the prose.
  assert.ok(readingTime(withFences) <= readingTime(prose) + 3, "code counted as prose");
});
