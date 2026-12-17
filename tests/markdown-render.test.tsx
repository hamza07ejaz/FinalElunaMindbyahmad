import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Render markdown in a child process and bring back the HTML.
 *
 * A parser that fails to advance does not throw — it loops, allocating for
 * ever, and takes the whole process down with it. In the browser that is the
 * "Page Unresponsive" dialog and Chrome's out-of-memory crash; in a test runner
 * it would kill the run before any assertion could report what happened. A
 * child with a small heap and a short deadline turns that into an ordinary,
 * readable failure.
 */
const sandbox = mkdtempSync(join(process.cwd(), ".test-run-"));
process.on("exit", () => { try { rmSync(sandbox, { recursive: true, force: true }); } catch {} });

function renderInChild(markdown: string): string {
  const script = join(sandbox, "render.mjs");
  const input = join(sandbox, "input.txt");
  writeFileSync(input, markdown);
  writeFileSync(
    script,
    `import { readFileSync } from "node:fs";
     import { renderToString } from "react-dom/server.node";
     import React from "react";
     import { Markdown } from ${JSON.stringify(pathToFileURL(join(process.cwd(), "app/_components/Markdown.tsx")).href)};
     const text = readFileSync(${JSON.stringify(input)}, "utf8");
     process.stdout.write(renderToString(React.createElement(Markdown, { text })));`,
  );

  try {
    return execFileSync(
      process.execPath,
      ["--max-old-space-size=256", "--import", join(process.cwd(), "tests/register.mjs"), script],
      { encoding: "utf8", timeout: 15_000, stdio: ["ignore", "pipe", "pipe"], cwd: process.cwd() },
    );
  } catch (e: any) {
    if (e?.signal === "SIGTERM" || e?.killed) throw new Error("the parser never finished — it is not advancing");
    const why = `${e?.stderr ?? ""}`;
    if (/out of memory/i.test(why)) throw new Error("the parser allocated until the heap ran out — it is not advancing");
    throw new Error(`render failed: ${why.slice(0, 400) || e?.message}`);
  }
}

test("a table with more than one column renders as a table", () => {
  const html = renderInChild(["| Term | Meaning |", "| --- | --- |", "| Osmosis | Water moving |"].join("\n"));

  assert.match(html, /<table/, "no table in the output");
  assert.match(html, /Osmosis/);
});

test("an aligned separator row renders as a table", () => {
  const html = renderInChild(["| Left | Right |", "|:---|---:|", "| a | b |"].join("\n"));

  assert.match(html, /<table/, "no table in the output");
});

test("a stray table row on its own does not stop the parser", () => {
  const html = renderInChild(["Some notes.", "", "| orphan | row |", "", "The end."].join("\n"));

  assert.match(html, /The end\./, "the parser never reached the text after the stray row");
});

test("a post the size of a real article renders without exhausting memory", () => {
  const out: string[] = ["# Study notes", ""];
  for (let s = 0; s < 60; s++) {
    out.push(`## Section ${s + 1}`, "");
    out.push(`This explains the **core idea** behind topic ${s + 1} and the term *equilibrium*.`, "");
    for (let b = 0; b < 6; b++) out.push(`- Point ${b + 1}: a claim with \`a term\` and **emphasis**`);
    out.push("", "| Term | Meaning |", "| --- | --- |");
    for (let r = 0; r < 4; r++) out.push(`| Term ${r} | A definition of term ${r} |`);
    out.push("", `> Worth remembering: section ${s + 1} is examinable.`, "");
    for (let n = 0; n < 4; n++) out.push(`${n + 1}. Step ${n + 1} of the method`);
    out.push("");
  }
  const text = out.join("\n");
  assert.ok(text.length > 20_000, `sample too small: ${text.length} chars`);

  const html = renderInChild(text);

  assert.match(html, /Section 60/, "the parser did not reach the end of the post");
});

/**
 * Links.
 *
 * A blog without working links is not a blog. Only absolute http(s) addresses
 * used to become links; a link to another page on the site, to a heading
 * further down the post, or to an email address fell through and was printed
 * as the raw markdown that produced it.
 */

test("an external link opens in a new tab and is safe to open", () => {
  const html = renderInChild("See [the study](https://example.com/paper) for the numbers.");

  assert.match(html, /<a[^>]+href="https:\/\/example\.com\/paper"/);
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="[^"]*noopener/);
});

test("a link to another page on the site is a link", () => {
  const html = renderInChild("Our [pricing](/pricing) is simple.");

  assert.match(html, /<a[^>]+href="\/pricing"/, "internal link was not rendered as a link");
  assert.ok(!/\[pricing\]\(\/pricing\)/.test(html), "the raw markdown was printed instead");
});

test("an internal link stays in the app rather than opening a tab", () => {
  const html = renderInChild("Our [pricing](/pricing) is simple.");
  const anchor = html.match(/<a[^>]+href="\/pricing"[^>]*>/)?.[0] ?? "";

  assert.ok(!anchor.includes('target="_blank"'), `internal link opens a new tab: ${anchor}`);
});

test("a link to a heading in the same post is a link", () => {
  const html = renderInChild("Skip to [the method](#the-method).");

  assert.match(html, /<a[^>]+href="#the-method"/, "anchor link was not rendered");
});

test("an email address becomes a mailto link", () => {
  const html = renderInChild("Write to [us](mailto:hi@elunamind.com).");

  assert.match(html, /<a[^>]+href="mailto:hi@elunamind\.com"/);
});

test("a link to a script is refused", () => {
  // An admin writes the posts, but a pasted link is still untrusted input and
  // javascript: in an href runs on click.
  const html = renderInChild("Careful [here](javascript:alert(1)).");

  assert.ok(!/href="javascript/i.test(html), "a javascript: link was rendered");
});

/**
 * Headings carry an id, so a section can be linked to and so the table of
 * contents on the post page has something to point at.
 */
test("a heading can be linked to", () => {
  const html = renderInChild("## The method that works\n\nBody text.");

  assert.match(html, /id="the-method-that-works"/, "heading has no id to link to");
});

test("two headings with the same words get different ids", () => {
  const html = renderInChild("## Summary\n\nOne.\n\n## Summary\n\nTwo.");
  const ids = [...html.matchAll(/id="(summary[^"]*)"/g)].map((m) => m[1]);

  assert.equal(new Set(ids).size, ids.length, `duplicate ids: ${ids.join(", ")}`);
});
