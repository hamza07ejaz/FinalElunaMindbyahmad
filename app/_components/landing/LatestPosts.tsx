import Link from "next/link";
import { supabaseAdmin } from "../../../lib/supabase/admin";
import { CARD_FIELDS, PostCard, type CardPost } from "../PostCard";

/**
 * The newest posts, on the home page.
 *
 * Worth the space for two reasons that have nothing to do with looks: a blog
 * nobody can find from the front page is a blog nobody reads, and internal
 * links from the most-crawled page on the site are how new posts get indexed
 * quickly instead of waiting for a crawler to wander into /blog.
 *
 * Three, because three fits one row on a desktop and reads as a complete
 * thought rather than a truncated list.
 */
const HOW_MANY = 3;

async function latest(): Promise<CardPost[]> {
  try {
    const { data, error } = await supabaseAdmin()
      .from("blog_posts").select(CARD_FIELDS)
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .limit(HOW_MANY);
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as CardPost[];
  } catch (err) {
    /*
     * The home page is prerendered, so a database problem here would fail the
     * whole deployment. Losing a section is survivable; losing the site over
     * three blog links is not.
     */
    console.error("latest posts unavailable:", (err as Error)?.message);
    return [];
  }
}

export async function LatestPosts() {
  const posts = await latest();

  // Nothing published yet: show nothing at all rather than an empty shelf.
  if (posts.length === 0) return null;

  return (
    <section className="px-4 py-20 sm:px-6" aria-labelledby="from-the-blog">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="from-the-blog" className="text-3xl sm:text-4xl">From the blog</h2>
            <p className="lede mt-3">How to revise, what we are building, and the honest limits of studying with AI.</p>
          </div>
          <Link href="/blog" className="btn btn-ghost btn-sm shrink-0">All posts →</Link>
        </div>

        <ul className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((p) => (
            <li key={p.slug} className="h-full"><PostCard post={p} /></li>
          ))}
        </ul>
      </div>
    </section>
  );
}
