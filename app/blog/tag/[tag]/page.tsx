import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { supabaseAdmin } from "../../../../lib/supabase/admin";
import { getSettings } from "../../../../lib/settings";
import { CARD_FIELDS, PostCard, type CardPost } from "../../../_components/PostCard";
import { SiteNav } from "../../../_components/landing/SiteNav";
import { Footer } from "../../../_components/landing/Footer";

export const revalidate = 300;
type Props = { params: Promise<{ tag: string }> };

/**
 * Everything written about one subject.
 *
 * Worth a page of its own rather than a filter on /blog: a reader who liked a
 * post wants more of the same subject, and a page per subject is something
 * that can be linked to, shared, and found in a search for that subject.
 */
async function postsTagged(tag: string): Promise<CardPost[]> {
  try {
    const { data, error } = await supabaseAdmin()
      .from("blog_posts").select(CARD_FIELDS)
      .eq("status", "published")
      .contains("tags", [tag])
      .order("published_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as CardPost[];
  } catch (err) {
    console.error("tag archive unavailable:", (err as Error)?.message);
    return [];
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { tag } = await params;
  const name = decodeURIComponent(tag);
  const { branding } = await getSettings();

  return {
    title: `${name} — ${branding.siteName} blog`,
    description: `Posts about ${name} from the ${branding.siteName} blog.`,
    alternates: { canonical: `/blog/tag/${tag}` },
  };
}

export default async function TagArchive({ params }: Props) {
  const { flags } = await getSettings();
  if (!flags.blogEnabled) notFound();

  const { tag } = await params;
  const name = decodeURIComponent(tag);
  const posts = await postsTagged(name);

  /*
   * A tag nobody has used is a 404, not an empty page.
   *
   * Tags come out of a URL, so any word at all can be typed into one. Serving
   * an empty "Posts about xyz" page for each would let a crawler index an
   * unbounded number of near-identical thin pages, which is the one thing a
   * tag archive can actively do to harm a site.
   */
  if (posts.length === 0) notFound();

  return (
    <div className="relative">
      <SiteNav />
      <header className="px-4 pb-10 pt-36 sm:px-6">
        <div className="mx-auto max-w-5xl">
          <Link href="/blog" className="text-sm text-muted transition-colors hover:text-paper">← All posts</Link>
          <h1 className="mt-5 text-4xl">{name}</h1>
          <p className="lede mt-3">
            {posts.length} {posts.length === 1 ? "post" : "posts"} about {name}.
          </p>
        </div>
      </header>

      <section className="px-4 pb-24 sm:px-6">
        <div className="mx-auto max-w-5xl">
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((p) => <li key={p.slug} className="h-full"><PostCard post={p} /></li>)}
          </ul>
        </div>
      </section>
      <Footer />
    </div>
  );
}
