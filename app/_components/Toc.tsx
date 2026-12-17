"use client";

import { useEffect, useState } from "react";
import type { Heading } from "../../lib/toc";

/**
 * The index down the side of a post.
 *
 * Two jobs: let a reader jump to the part they came for, and show them where
 * they are in a long article. The second is why this is a client component —
 * the list itself is static, but the highlight follows the scroll.
 *
 * Hidden entirely for a post with fewer than three headings, where a contents
 * list is just furniture.
 */
export function Toc({ headings }: { headings: Heading[] }) {
  const [active, setActive] = useState<string>("");

  useEffect(() => {
    if (headings.length === 0) return;

    /*
     * Which heading is the reader at.
     *
     * An IntersectionObserver rather than a scroll handler: the browser does
     * the work off the main thread and reports only when something crosses the
     * line, instead of running on every scroll event of a long article.
     *
     * The margin puts the trigger line near the top of the viewport, so the
     * highlight moves when a heading reaches reading position rather than when
     * it first appears at the bottom of the screen.
     */
    const seen = new Map<string, boolean>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting);
        // The first heading currently in view, in document order, so scrolling
        // back up highlights the section being re-read rather than the last
        // one crossed.
        const current = headings.find((h) => seen.get(h.id));
        if (current) setActive(current.id);
      },
      { rootMargin: "-80px 0px -70% 0px", threshold: 0 },
    );

    const nodes = headings
      .map((h) => document.getElementById(h.id))
      .filter((n): n is HTMLElement => n !== null);
    nodes.forEach((n) => observer.observe(n));

    return () => observer.disconnect();
  }, [headings]);

  if (headings.length < 3) return null;

  // Levels are normalised so a post that starts at ### does not indent its
  // whole contents list into the margin.
  const shallowest = Math.min(...headings.map((h) => h.level));

  return (
    <nav aria-labelledby="contents-heading" className="text-sm">
      <h2 id="contents-heading" className="mb-3 font-display text-xs uppercase tracking-wider text-muted">
        In this post
      </h2>
      <ol className="space-y-1.5 border-l border-white/10">
        {headings.map((h) => (
          <li key={h.id} style={{ paddingLeft: `${(h.level - shallowest) * 12 + 12}px` }}>
            <a
              href={`#${h.id}`}
              aria-current={active === h.id ? "location" : undefined}
              className={`-ml-px block border-l py-0.5 transition-colors ${
                active === h.id
                  ? "border-lamp text-lamp"
                  : "border-transparent text-muted hover:text-paper"
              }`}
            >
              {h.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
