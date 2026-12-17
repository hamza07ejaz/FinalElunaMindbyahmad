import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyHref } from "../lib/links";

/**
 * What kind of link an address is, and whether it is safe to render at all.
 *
 * Posts are written by an admin, but a URL pasted into a post is still
 * untrusted text: it may have come from a document, a client, or an AI draft.
 * A scheme that executes on click has no business reaching an href, and the
 * check belongs somewhere testable rather than inline in a render function.
 */

test("an external address opens in a new tab", () => {
  const link = classifyHref("https://example.com/paper");

  assert.equal(link.kind, "external");
  assert.equal(link.newTab, true);
});

test("a path on this site stays in the app", () => {
  const link = classifyHref("/pricing");

  assert.equal(link.kind, "internal");
  assert.equal(link.newTab, false);
});

test("a link to a heading in the same page is an anchor", () => {
  const link = classifyHref("#the-method");

  assert.equal(link.kind, "anchor");
  assert.equal(link.newTab, false);
});

test("an email address is a mail link", () => {
  const link = classifyHref("mailto:hi@elunamind.com");

  assert.equal(link.kind, "mail");
});

test("a telephone number is a dial link", () => {
  assert.equal(classifyHref("tel:+923001234567").kind, "mail");
});

test("a scheme that runs code is refused", () => {
  for (const bad of [
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "  javascript:alert(1)",
    "java\tscript:alert(1)",
    "data:text/html;base64,PHNjcmlwdD4=",
    "vbscript:msgbox",
  ]) {
    assert.equal(classifyHref(bad).kind, "unsafe", `allowed ${JSON.stringify(bad)}`);
  }
});

test("an empty or missing address is refused", () => {
  assert.equal(classifyHref("").kind, "unsafe");
  assert.equal(classifyHref("   ").kind, "unsafe");
});

test("a protocol-relative address is treated as external", () => {
  // //evil.com inherits the current scheme and leaves the site, so it is not
  // an internal path however much it looks like one.
  const link = classifyHref("//example.com/page");

  assert.equal(link.kind, "external");
  assert.equal(link.newTab, true);
});

test("a backslash path is not mistaken for an internal one", () => {
  // Browsers read /\evil.com as a protocol-relative address.
  assert.equal(classifyHref("/\\example.com").kind, "external");
});
