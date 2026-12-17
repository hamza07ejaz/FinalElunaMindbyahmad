/**
 * Headings, their addresses, and how long a post takes to read.
 *
 * The renderer and the contents list both have to produce the same ids for the
 * same headings, including the way repeats are numbered, or every entry in the
 * list is a link to nowhere. They share headingId for exactly that reason.
 */

import { slugify } from "./blog";

/**
 * The id for one heading, unique within a document.
 *
 * `used` is carried by the caller and added to as it goes, so the renderer
 * walking a post and the contents list walking the same post number their
 * repeats identically: "summary", then "summary-2", in both.
 */
export function headingId(text: string, used: Set<string>): string {
  // Formatting marks belong to how the heading looks, not to what it is
  // called, so they are taken off before the id is made: "The **core** idea"
  // and "The core idea" are the same section.
  const plain = text
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*([^*]*)\*\*/g, "$1")
    .replace(/\*([^*]*)\*/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");

  const base = slugify(plain) || "section";

  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
  used.add(id);
  return id;
}

export type Heading = { id: string; text: string; level: number };

/**
 * The headings of a post, in the order they appear.
 *
 * Fenced code is skipped: a shell comment and a markdown heading are written
 * the same way, and a post about the command line would otherwise fill its own
 * contents list with lines of script.
 */
export function tableOfContents(markdown: string): Heading[] {
  const used = new Set<string>();
  const found: Heading[] = [];
  let inFence = false;

  for (const line of (markdown ?? "").replace(/\r/g, "").split("\n")) {
    if (line.trim().startsWith("```")) { inFence = !inFence; continue; }
    if (inFence) continue;

    const head = line.match(/^(#{1,4})\s+(.*\S)\s*$/);
    if (!head) continue;

    const text = head[2].trim();
    found.push({ id: headingId(text, used), text, level: head[1].length });
  }

  return found;
}

/** Words an adult reads in a minute of ordinary prose. */
const WORDS_PER_MINUTE = 220;

/**
 * Roughly how long a post takes to read, in whole minutes.
 *
 * Code is dropped before counting: nobody reads a forty-line listing at
 * reading speed, and counting it as prose turns a ten-minute article into a
 * claimed half hour, which makes the figure worse than not showing one.
 *
 * Always at least a minute, because "0 min read" tells a reader nothing.
 */
export function readingTime(markdown: string): number {
  const prose = (markdown ?? "")
    .replace(/```[\s\S]*?```/g, " ")   // fenced code
    .replace(/`[^`]*`/g, " ")          // inline code
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1") // link and image targets
    .replace(/[#>*_|-]/g, " ");

  const words = prose.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}
