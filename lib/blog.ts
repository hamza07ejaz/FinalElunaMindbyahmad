/**
 * The parts of a blog post that search engines read.
 *
 * Kept in one place because there were two copies of the slug rule in the
 * codebase, each wrong in a different way, and because the words that belong
 * in a search result are decided in three places at once — the post page, the
 * list, and the home page — which is exactly how they drift apart.
 */

/** The longest a slug may be. Long enough to read, short enough to share. */
const SLUG_MAX = 70;

/** Google shows about this much of a description. Past it is wasted. */
const DESCRIPTION_MAX = 160;

/**
 * Turn a title into the address the post will live at.
 *
 * Accents are folded to their plain letters rather than deleted, so "Révision"
 * becomes "revision" and not "rvision". The length cut lands on a word
 * boundary: cutting mid-word leaves both a meaningless last word and a
 * trailing hyphen, and a trailing hyphen in a URL looks like a mistake to
 * everyone who sees it.
 *
 * A title with no Latin letters in it — Urdu, Arabic, Chinese — leaves nothing
 * to build an address from. Rather than publish at an empty path, such a post
 * gets a dated one, which the editor can then replace by hand.
 */
export function slugify(input: string): string {
  const folded = (input ?? "")
    .normalize("NFKD")
    // Strip the combining marks NFKD just separated out, so é → e.
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  const words = folded.replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return `post-${new Date().toISOString().slice(0, 10)}`;

  let slug = "";
  for (const word of words) {
    const next = slug ? `${slug}-${word}` : word;
    if (next.length > SLUG_MAX) break;
    slug = next;
  }

  // A single word longer than the limit still has to fit somehow.
  if (!slug) slug = words[0].slice(0, SLUG_MAX);

  return slug;
}

/**
 * Whether a slug an editor typed is usable as it stands.
 *
 * Checked rather than quietly rewritten: someone who types a slug by hand
 * means it, and silently changing it is how a link that was shared stops
 * working. A slash is refused because it would change which route the post
 * answers on, not merely how it reads.
 */
export function slugLooksRight(slug: string): boolean {
  if (!slug || slug.length > SLUG_MAX) return false;
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}

/** Cut at a word and mark the cut, so a description never ends mid-word. */
function clamp(text: string, max: number): string {
  const tidy = text.replace(/\s+/g, " ").trim();
  if (tidy.length <= max) return tidy;
  const cut = tidy.slice(0, max - 1);
  const atWord = cut.slice(0, cut.lastIndexOf(" "));
  return `${(atWord || cut).replace(/[,;:.\s]+$/, "")}…`;
}

export type PostMeta = {
  title: string;
  excerpt?: string | null;
  meta_title?: string | null;
  meta_description?: string | null;
};

/**
 * What the <title> and description should say.
 *
 * The editor may write both for search, separately from the headline above the
 * article — a headline is written to be read in place, a meta title to be
 * chosen from a list of ten results. When either is left empty the post's own
 * words stand in, so nothing is ever published with an empty description,
 * which is one of the few things that reliably costs a post its ranking.
 */
export function metaFor(post: PostMeta, siteName: string): { title: string; description: string } {
  const title = (post.meta_title || "").trim() || post.title;
  const described = (post.meta_description || "").trim() || (post.excerpt || "").trim();

  return {
    title: clamp(title, 70),
    description: clamp(described || `${post.title} — study notes from ${siteName}.`, DESCRIPTION_MAX),
  };
}

/**
 * How wide a cover is actually drawn, so the browser can pick a size before it
 * has laid the page out.
 *
 * These feed next/image's `sizes`, which is what makes the covers adaptive: it
 * renders the srcset, serves WebP or AVIF where the browser takes it, and
 * resizes on the host. Supabase can resize too, from a /render/image/public/
 * URL, but only on its Pro plan and above — and a width appended to an
 * ordinary /object/public/ URL is ignored outright, which would produce a
 * srcset of four identical full-size pictures with four different widths
 * claimed. Letting the host do it works on any Supabase plan.
 *
 * The article column is capped, so on a wide screen the cover never needs more
 * than its own width.
 */
export const COVER_SIZES = "(max-width: 680px) 100vw, 680px";

/** The same, for the smaller pictures on the list and the home page. */
export const CARD_SIZES = "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 360px";

/**
 * An image's real dimensions, read from its header.
 *
 * Stored alongside the post so a browser can reserve the right space before
 * the cover arrives, rather than shoving the article down the page when it
 * lands. Only the header is parsed: no decoding library to keep up to date,
 * and a malformed file costs a few bytes of reading instead of an exception in
 * an admin route.
 *
 * Returns null for anything it is not certain of — WebP and AVIF among them,
 * whose headers come in several shapes. A missing size costs a little layout
 * shift; a wrong one draws the picture at the wrong shape on every visit, so
 * guessing is the worse failure.
 */
export function imageSize(bytes: Uint8Array, mime: string): { width: number; height: number } | null {
  const at = (i: number) => bytes[i]!;
  const be16 = (i: number) => (at(i) << 8) | at(i + 1);
  const be32 = (i: number) => ((at(i) << 24) | (at(i + 1) << 16) | (at(i + 2) << 8) | at(i + 3)) >>> 0;
  const le16 = (i: number) => at(i) | (at(i + 1) << 8);

  const ok = (width: number, height: number) =>
    Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 && width <= 65535 && height <= 65535
      ? { width, height }
      : null;

  try {
    if (mime === "image/png") {
      // Must really be a PNG: the signature, then IHDR, whose width and height
      // sit at a fixed offset as the first chunk.
      if (bytes.length < 24) return null;
      if (at(0) !== 0x89 || at(1) !== 0x50 || at(2) !== 0x4e || at(3) !== 0x47) return null;
      return ok(be32(16), be32(20));
    }

    if (mime === "image/gif") {
      // "GIF8", then the logical screen size — little-endian, unlike the rest.
      if (bytes.length < 10) return null;
      if (at(0) !== 0x47 || at(1) !== 0x49 || at(2) !== 0x46) return null;
      return ok(le16(6), le16(8));
    }

    if (mime === "image/jpeg") {
      if (bytes.length < 4 || at(0) !== 0xff || at(1) !== 0xd8) return null;

      /*
       * Walk the segments to the frame header.
       *
       * A JPEG is a chain of marker segments and the size is not in the first
       * one; it is in the start-of-frame, which can sit after any amount of
       * metadata. Height comes before width here — the reverse of PNG — which
       * is a mistake that reads perfectly well and silently transposes every
       * cover on the site.
       */
      let i = 2;
      while (i + 9 < bytes.length) {
        if (at(i) !== 0xff) { i++; continue; }
        const marker = at(i + 1);

        // Padding between segments, and markers that carry no payload.
        if (marker === 0xff || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) { i += 2; continue; }

        const isFrame = marker >= 0xc0 && marker <= 0xcf
          && marker !== 0xc4   // Huffman table
          && marker !== 0xc8   // reserved
          && marker !== 0xcc;  // arithmetic coding table
        if (isFrame) return ok(be16(i + 7), be16(i + 5));

        const length = be16(i + 2);
        if (length < 2) return null; // malformed; stop rather than loop
        i += 2 + length;
      }
    }
  } catch {
    // A header that runs off the end of a truncated file is not worth an
    // error: the post works without the dimensions.
  }
  return null;
}
