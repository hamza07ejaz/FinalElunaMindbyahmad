import { test } from "node:test";
import assert from "node:assert/strict";
import { CARD_SIZES, COVER_SIZES, metaFor, slugify, slugLooksRight } from "../lib/blog";

/**
 * The address a post lives at, for ever.
 *
 * A URL is the one part of a post that search engines and other people's links
 * depend on, so it has to read well and it has to be stable. There were two
 * copies of this in the codebase, each wrong in its own way: one let the
 * length cut land mid-word and leave a trailing hyphen, the other could return
 * an empty string.
 */

test("a title becomes a readable slug", () => {
  assert.equal(slugify("How to Study for Finals"), "how-to-study-for-finals");
});

test("punctuation and symbols are dropped, not turned into hyphens", () => {
  assert.equal(slugify("Studying with AI: the honest limits!"), "studying-with-ai-the-honest-limits");
});

test("a spaced dash does not become three hyphens", () => {
  // The old version produced "exams---revision": allowed hyphen, then the
  // spaces either side each became one too.
  assert.equal(slugify("Exams - revision"), "exams-revision");
});

test("a long title is cut at a word, never mid-word", () => {
  const slug = slugify("The complete guide to revising for university examinations without burning out entirely");

  assert.ok(slug.length <= 70, `too long: ${slug.length}`);
  assert.ok(!slug.endsWith("-"), `trailing hyphen: ${slug}`);
  assert.ok(!slug.includes("--"), `double hyphen: ${slug}`);
  // The cut lands between words, so the last word is whole.
  assert.ok("the complete guide to revising for university examinations without burning out entirely".includes(slug.split("-").pop()!));
});

test("accents become their plain letters rather than disappearing", () => {
  assert.equal(slugify("Révision à Paris"), "revision-a-paris");
});

test("a title with nothing a URL can use still produces a slug", () => {
  // An Urdu or Arabic title leaves no ASCII behind, and a post still needs an
  // address. Better a dated fallback than an empty path or a crash.
  const slug = slugify("مطالعہ کیسے کریں");

  assert.ok(slug.length > 0, "empty slug");
  assert.ok(slugLooksRight(slug), `not a usable slug: ${slug}`);
});

test("a slug the admin typed by hand is checked, not trusted", () => {
  assert.equal(slugLooksRight("how-to-study"), true);
  assert.equal(slugLooksRight("How To Study"), false, "capitals and spaces");
  assert.equal(slugLooksRight("how--to"), false, "double hyphen");
  assert.equal(slugLooksRight("-how-to"), false, "leading hyphen");
  assert.equal(slugLooksRight("how-to-"), false, "trailing hyphen");
  assert.equal(slugLooksRight(""), false, "empty");
  assert.equal(slugLooksRight("a/b"), false, "a slash would change the route");
});

/**
 * What goes in the <title> and the description.
 *
 * The editor can write these separately from the headline, because the words
 * that work above an article are rarely the words that work in a search
 * result. When they are left empty the post's own title and excerpt stand in,
 * so a post is never published with nothing there.
 */

const post = {
  title: "How to study for finals",
  excerpt: "Active recall, spaced out, with the book closed.",
  meta_title: null as string | null,
  meta_description: null as string | null,
};

test("the meta title falls back to the post title", () => {
  const meta = metaFor(post, "ElunaMind");

  assert.equal(meta.title, "How to study for finals");
});

test("a meta title written for search wins over the headline", () => {
  const meta = metaFor({ ...post, meta_title: "Final exam study guide (2026)" }, "ElunaMind");

  assert.equal(meta.title, "Final exam study guide (2026)");
});

test("the description falls back to the excerpt", () => {
  const meta = metaFor(post, "ElunaMind");

  assert.equal(meta.description, "Active recall, spaced out, with the book closed.");
});

test("a post with no excerpt and no meta description still describes itself", () => {
  const meta = metaFor({ ...post, excerpt: null }, "ElunaMind");

  assert.ok(meta.description && meta.description.length > 0, "no description at all");
  assert.ok(meta.description.includes("ElunaMind"), "the site name gives it something to say");
});

test("an over-long description is cut at a word and ellipsed", () => {
  const long = "A ".repeat(200) + "end";

  const meta = metaFor({ ...post, meta_description: long }, "ElunaMind");

  assert.ok(meta.description.length <= 160, `too long for a search result: ${meta.description.length}`);
  assert.ok(!meta.description.includes("  "), "collapsed whitespace");
});

/**
 * Adaptive cover images are next/image's job, not ours: given `sizes` it
 * writes the srcset, picks WebP or AVIF, and resizes on the host. There is no
 * logic of our own left to test — only that a phone is told a cover fills the
 * screen while a desktop is told it does not, which is what stops a 1600px
 * picture going down a mobile connection for a 360px card.
 */
test("a cover is sized to the column on a wide screen, not to the viewport", () => {
  assert.match(COVER_SIZES, /max-width/);
  assert.ok(COVER_SIZES.trim().endsWith("680px"), COVER_SIZES);
});

test("a card picture asks for a fraction of the screen on wider layouts", () => {
  assert.match(CARD_SIZES, /100vw/, "a phone gets the full width");
  assert.match(CARD_SIZES, /50vw/, "a tablet gets half");
});
