import Link from "next/link";
import Image from "next/image";
import { CARD_SIZES } from "../../lib/blog";

/**
 * One post, as it appears in a list.
 *
 * Shared by /blog and the home page so a post looks the same in both and the
 * image rules only have to be right once.
 */
export type CardPost = {
  slug: string;
  title: string;
  excerpt: string | null;
  cover_url: string | null;
  cover_alt?: string | null;
  tags?: string[] | null;
  published_at: string | null;
};

/** The fields a card needs, for the queries that feed it. */
export const CARD_FIELDS = "slug,title,excerpt,cover_url,cover_alt,tags,published_at";

const when = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

export function PostCard({ post }: { post: CardPost }) {
  return (
    <Link
      href={`/blog/${post.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02] transition-colors hover:border-violet-400/40"
    >
      {post.cover_url ? (
        /*
         * A fixed 16:9 frame with the picture cropped into it.
         *
         * Covers arrive at whatever shape the author had to hand, and a row of
         * cards at mismatched heights looks broken. `fill` plus a frame with a
         * set ratio means the row stays even whatever is uploaded, and `sizes`
         * stops a phone fetching a 1600px picture for a card a third that wide.
         */
        <div className="relative aspect-[16/9] w-full overflow-hidden bg-white/5">
          <Image
            src={post.cover_url}
            alt={post.cover_alt || post.title}
            fill
            sizes={CARD_SIZES}
            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        </div>
      ) : (
        // No cover: a plain band, so a post without a picture still lines up
        // with the ones that have one.
        <div className="aspect-[16/9] w-full bg-gradient-to-br from-violet-500/15 to-transparent" />
      )}

      <div className="flex flex-1 flex-col p-5">
        <h3 className="font-display text-lg leading-snug text-paper transition-colors group-hover:text-lamp">
          {post.title}
        </h3>
        {post.excerpt && <p className="lede mt-2 line-clamp-3 text-sm">{post.excerpt}</p>}
        <p className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-4 text-xs text-muted">
          {post.published_at && <time dateTime={post.published_at}>{when(post.published_at)}</time>}
          {(post.tags ?? []).slice(0, 2).map((t) => <span key={t} className="chip">{t}</span>)}
        </p>
      </div>
    </Link>
  );
}
