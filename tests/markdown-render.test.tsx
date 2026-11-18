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
// Inside the project, so the child resolves react and react-dom the same way
// the app does. Removed when the run ends.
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
  assert.match(html, /Water moving/);
});

test("an aligned separator row renders as a table", () => {
  const html = renderInChild(["| Left | Right |", "|:---|---:|", "| a | b |"].join("\n"));

  assert.match(html, /<table/, "no table in the output");
});

test("a stray table row on its own does not stop the parser", () => {
  const html = renderInChild(["Some notes.", "", "| orphan | row |", "", "The end."].join("\n"));

  assert.match(html, /The end\./, "the parser never reached the text after the stray row");
});

test("notes the size a file produces render without exhausting memory", () => {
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

  assert.match(html, /Section 60/, "the parser did not reach the end of the notes");
});
