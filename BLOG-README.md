# Blog — full functionality

Drop-in files. Copy over your project keeping the same paths.

**This replaces the earlier `eluna-blog-seo.zip`** — it contains those files plus
this round's. If you already applied that one, just copy this over the top.

Still only the files the blog work touches, so nothing else gets overwritten.

## Run first

```
supabase/017_blog_seo.sql
```

Supabase → SQL Editor. Safe to run twice, and safe with posts already in it.
Skip it if you ran it earlier.

---

## Important: `app/_components/Markdown.tsx`

This file in the pack **contains last month's three fixes as well as this
round's work**:

1. the `isTableSep` regex (tables with 2+ columns)
2. the paragraph branch always consuming a line (the infinite loop)
3. `memo` + `useMemo` (re-parsing on every keystroke)

My working copy had been rebuilt from `elunamind-fast.zip`, which predates those
fixes, so I re-applied them and re-created the tests that caught them before
touching the file. Copy this version over whatever you have — it is strictly
ahead of both.

---

## What this round added

### Hyperlinks — these were broken

Only absolute `http(s)` addresses became links. Everything else fell through
and was printed as the raw markdown that produced it:

| markdown | before | now |
|---|---|---|
| `[the study](https://example.com)` | link | link, new tab, `rel="noopener noreferrer"` |
| `[pricing](/pricing)` | **printed as text** | link, stays in the app |
| `[the method](#the-method)` | **printed as text** | jumps to that heading |
| `[us](mailto:hi@…)` | **printed as text** | mail link |
| `[x](javascript:…)` | printed as text | refused, text kept |

Internal links were the ones that mattered most — they are how a reader moves
around the site and how a new post gets found — and they were the ones that
silently did not work.

The editor now has **Link / Bold / Heading** buttons that wrap whatever is
selected, because link syntax is the one piece of markdown that renders as its
own source code when it is slightly wrong.

### Headings were `<div>`s

A post had no document outline at all: nothing for a screen reader to jump
between, nothing to link to, nothing a search engine reads as structure. They
are now real `<h2>`–`<h5>` with ids, and repeated headings ("Summary" twice)
get distinct ids.

The page keeps its own `<h1>` (the post title), so markdown levels start at
`<h2>` and a post cannot produce a second `<h1>`.

### Index / table of contents

Built from the post's own headings — above the article on a narrow screen,
floated beside it on a wide one, with the current section highlighted as you
scroll (IntersectionObserver, not a scroll handler). Hidden on posts with fewer
than three headings.

It shares `headingId` with the renderer, so an entry can never point at
nothing. Code blocks are skipped — `# not a heading` in a shell snippet is not
a heading.

### The rest

- **Reading time** on posts and cards. Code is excluded from the count, so a
  long listing does not turn a 10-minute article into a claimed half hour.
- **Related posts** — shared tags first, newest filling the row.
- **Newer / older** navigation at the foot of a post.
- **Tag archives** at `/blog/tag/<tag>`, linked from the tags on a post. An
  unused tag is a 404 by design: serving an empty page for any word typed into
  the URL would let a crawler index unbounded thin pages.
- **RSS** at `/blog/feed.xml`, announced in the document head so readers find
  it themselves.
- **Sitemap** now includes tag archives, dated from their newest post, and only
  while they have posts on them.

## Tests

```
node --import ./tests/register.mjs --test "tests/*.test.ts" "tests/*.test.tsx"
```

54 tests. The render tests run the real component in a child process with a
small heap, so a parser that stops advancing shows up as a readable failure
instead of killing the run.

## Not done

**Pagination on `/blog`** — still one page capped at 50 posts. Worth doing
somewhere past 30 posts; below that it is a page nobody scrolls to the end of.
Say the word when the blog gets there.
