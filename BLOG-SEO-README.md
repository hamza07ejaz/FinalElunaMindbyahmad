# Blog: images, SEO metadata, and home page

Drop-in files. Copy them over your project keeping the same paths.

**These are only the files this change touches** — not a whole project copy — so
nothing from the previous round of fixes gets overwritten.

## Run this first

```
supabase/017_blog_seo.sql
```

In Supabase → SQL Editor. Safe to run twice, and safe on a database with posts
in it: every statement either adds something or leaves what is there alone.
Nothing is dropped and no existing row is rewritten.

It adds:

| | |
|---|---|
| `meta_title`, `meta_description` | written for search results, separate from the headline |
| `cover_alt` | what a screen reader says and what image search reads |
| `cover_width`, `cover_height` | so the page reserves space and does not jump |
| `blog_post_slugs` | remembers old addresses so a rename redirects instead of 404ing |
| `blog-media` bucket | public, 5 MB, images only — covers are served by storage, not by the app |

The bucket is public on purpose: a cover has to be readable by any browser and
by the crawlers that build link previews, so a signed URL would expire and the
social card would go blank. Your study-material bucket (`uploads`) stays
private — nothing here changes that.

## What changed

**Images.** The editor had a "cover image URL" box, which meant hosting the
picture somewhere else first. There is now an upload button that stores it in
the bucket and reads the real dimensions out of the file header. Covers appear
on the post, on `/blog` as cards, and on the home page.

**Adaptive sizing.** Covers go through `next/image` with a `sizes` hint, so a
phone fetches a picture its own width instead of the full upload, in WebP or
AVIF where the browser takes it. `next.config.ts` lists the Supabase host —
without that, `next/image` refuses to load it and every cover breaks *on the
deployed site only*.

Supabase can resize too, but only on its Pro plan, so this does not use it.
Letting the host resize works on any Supabase plan.

**Meta title and description.** Separate fields with live character counts that
warn before Google truncates. Left empty, the post's title and excerpt stand in,
so nothing is ever published with an empty description.

**URLs.** The slug is now editable, validated (lowercase, numbers, single
hyphens), and checked for collisions. Renaming a published post records the old
address and redirects it permanently, so existing links and search results keep
working.

The slug rule had two copies in the codebase and both were wrong: one cut long
titles mid-word leaving a trailing hyphen, the other turned `Exams - revision`
into `exams---revision`. Both now use one tested function in `lib/blog.ts`.

**Home page.** A "From the blog" section with the three newest posts, between
the FAQ and the closing call to action. Hidden with the blog flag, and renders
nothing until something is published. It also gives new posts internal links
from the most-crawled page on the site, which is how they get indexed quickly.

## Tests

```
node --import ./tests/register.mjs --test "tests/*.test.ts"
```

21 tests. The image-header tests run against real files written by an image
library rather than bytes typed into the test, because the point is to agree
with what real encoders produce.

## One thing to check

The blog post page renders Markdown through `app/_components/Markdown.tsx`. If
the Markdown parser fix from the previous round is not deployed, a post
containing a table will still hang the browser. Confirm that fix is live before
publishing a post with a table in it.
