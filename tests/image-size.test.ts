import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { imageSize } from "../lib/blog";

/**
 * Reading a picture's real dimensions from its first bytes.
 *
 * The post stores them so the browser can reserve the right space before the
 * cover arrives, instead of shoving the article down the page when it lands.
 * Only the header is parsed: no decoding library to keep up to date, and a
 * malformed file costs a few bytes of reading rather than a crash in an admin
 * route.
 *
 * The fixtures are real files written by an image library, not bytes typed out
 * here, because the whole point is to agree with what real encoders produce.
 */
const fixture = (name: string) => new Uint8Array(readFileSync(join(process.cwd(), "tests/fixtures", name)));

test("a PNG reports its dimensions", () => {
  assert.deepEqual(imageSize(fixture("cover.png"), "image/png"), { width: 1600, height: 900 });
});

test("a JPEG reports its dimensions", () => {
  // Width and height sit the other way round in a JPEG frame header than in a
  // PNG, which is exactly the kind of thing a test catches and a reading does
  // not: 1280x720 read backwards is a plausible-looking 720x1280.
  assert.deepEqual(imageSize(fixture("cover.jpg"), "image/jpeg"), { width: 1280, height: 720 });
});

test("a GIF reports its dimensions", () => {
  // A GIF stores its size little-endian, unlike every other format here.
  assert.deepEqual(imageSize(fixture("cover.gif"), "image/gif"), { width: 320, height: 240 });
});

test("a format we do not parse gives nothing rather than a guess", () => {
  // WebP and AVIF headers are not read. A missing size costs a little layout
  // shift; a wrong one draws the cover at the wrong shape on every visit.
  assert.equal(imageSize(fixture("cover.webp"), "image/webp"), null);
});

test("a truncated file does not throw", () => {
  const half = fixture("cover.png").slice(0, 12);

  assert.doesNotThrow(() => imageSize(half, "image/png"));
  assert.equal(imageSize(half, "image/png"), null);
});

test("a file that is not the image it claims to be gives nothing", () => {
  const notAnImage = new TextEncoder().encode("<html>this is not a picture at all</html>");

  assert.equal(imageSize(notAnImage, "image/jpeg"), null);
});

test("an empty file gives nothing", () => {
  assert.equal(imageSize(new Uint8Array(0), "image/png"), null);
});
