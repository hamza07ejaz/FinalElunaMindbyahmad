import Link from "next/link";
import Image from "next/image";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { supabaseAdmin } from "../../../lib/supabase/admin";
import { getSettings } from "../../../lib/settings";
import { siteUrl } from "../../../lib/site";
import { COVER_SIZES, metaFor } from "../../../lib/blog";
import { JsonLd, blogPosting } from "../../_components/JsonLd";
import { Markdown } from "../../_components/Markdown";
import { SiteNav } from "../../_components/landing/SiteNav";
import { Footer } from "../../_components/landing/Footer";

export const revalidate = 300;
type Props = { params: Promise<{ slug: string }> };

type Post = {
  slug: string;
  title: string;
  excerpt: string | null;
  content: string;
  cover_url: string | null;
  cover_alt: string | null;
  cover_width: number | null;
  cover_height: number | null;
  meta_title: string | null;
  meta_description: string | null;
  tags: string[] | null;
  author_name: string | null;
  published_at: string | null;
  updated_at: string | null;
};

const FIELDS =
  // updated_at is here for the structured data and the social card: Google
  // shows a "last updated" date, and without the column it would always be
  // the publish date even on a post rewritten a year later.
  "slug,title,excerpt,content,cover_url,cover_alt,cover_width,cover_height," +
  "meta_title,meta_description,tags,author_name,published_at,updated_at";

async function getPost(slug: string): Promise<Post | null> {
  const { data } = await supabaseAdmin()
    .from("blog_posts").select(FIELDS)
    .eq("slug", slug).eq("status", "published").maybeSingle();
  return (data as unknown as Post) ?? null;
}

/**
 * Where a post used to live.
 *
 * A post that has been renamed still has its old address in other people's
 * links and in search results, and answering those with a 404 is the most
 * expensive thing a blog can do to itself. The history table maps the old slug
 * to the post, and the page redirects permanently to wherever it is now.
 */
async function movedTo(oldSlug: string): Promise<string | null> {
  const { data } = await supabaseAdmin()
    .from("blog_post_slugs")
    .select("post_id, blog_posts!inner(slug,status)")
    .eq("slug", oldSlug)
    .maybeSingle();

  // The embedded row comes back as an object or a one-element array depending
  // on how the relationship is inferred, so both shapes are handled.
  type Joined = { blog_posts?: { slug: string; status: string } | { slug: string; status: string }[] | null };
  const joined = (data as Joined | null)?.blog_posts;
  const now = Array.isArray(joined) ? joined[0] : joined;

  if (!now || now.status !== "published" || now.slug === oldSlug) return null;
  return now.slug;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const [post, { branding }] = await Promise.all([getPost(slug), getSettings()]);
  if (!post) return { title: "Post not found", robots: { index: false, follow: false } };

  const meta = metaFor(post, branding.siteName);
  const cover = post.cover_url ? [{ url: post.cover_url, alt: post.cover_alt || post.title }] : undefined;

  return {
    title: meta.title,
    description: meta.description,
    alternates: { canonical: `/blog/${slug}` },
    openGraph: {
      type: "article",
      url: `${siteUrl()}/blog/${slug}`,
      siteName: branding.siteName,
      title: meta.title,
      description: meta.description,
      images: cover,
      publishedTime: post.published_at ?? undefined,
      modifiedTime: post.updated_at ?? undefined,
      authors: post.author_name ? [post.author_name] : undefined,
      tags: post.tags ?? undefined,
    },
    // Without this a shared link gets a small thumbnail instead of the banner,
    // which is most of the reason a cover image is worth having at all.
    twitter: {
      card: post.cover_url ? "summary_large_image" : "summary",
      title: meta.title,
      description: meta.description,
      images: post.cover_url ? [post.cover_url] : undefined,
    },
  };
}

export default async function BlogPost({ params }: Props) {
  const { flags, branding } = await getSettings();
  if (!flags.blogEnabled) notFound();

  const { slug } = await params;
  const post = await getPost(slug);

  if (!post) {
    const now = await movedTo(slug);
    if (now) permanentRedirect(`/blog/${now}`);
    notFound();
  }

  const schema = blogPosting(siteUrl(), branding.siteName, post);
  const coverAlt = post.cover_alt || post.title;

  return (
    <div className="relative">
      <JsonLd data={schema} />
      <SiteNav />
      <article className="px-4 pb-20 pt-36 sm:px-6">
        <div className="mx-auto max-w-2xl">
          <Link href="/blog" className="text-sm text-muted transition-colors hover:text-paper">← All posts</Link>
          <h1 className="mt-5 text-4xl leading-tight">{post.title}</h1>
          <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            {post.author_name && <span>{post.author_name}</span>}
            {post.published_at && (
              <time dateTime={post.published_at}>
                {new Date(post.published_at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}
              </time>
            )}
          </p>

          {post.cover_url && (
            /*
             * Adaptive, and the only image on the page above the fold.
             *
             * `sizes` is what makes it adaptive: the browser is told the cover
             * never exceeds the article column, so a phone fetches a picture
             * its own width instead of the full upload. `priority` is set
             * because this is the largest thing on screen when the page opens
             * — leaving it lazy would mean the reader watches it arrive.
             *
             * Stored dimensions give the right aspect ratio, so the space is
             * reserved and the article does not jump when the picture lands.
             * Without them, 16:9 is assumed and `object-cover` keeps a cover
             * of another shape from being stretched.
             */
            <div className="relative mt-8 overflow-hidden rounded-2xl border border-white/10">
              <Image
                src={post.cover_url}
                alt={coverAlt}
                width={post.cover_width || 1600}
                height={post.cover_height || 900}
                sizes={COVER_SIZES}
                priority
                className="h-auto w-full object-cover"
              />
            </div>
          )}

          <div className="mt-10"><Markdown text={post.content} /></div>
          {(post.tags ?? []).length > 0 && (
            <p className="mt-10 flex flex-wrap gap-2">{(post.tags ?? []).map((t) => <span key={t} className="chip">{t}</span>)}</p>
          )}
        </div>
      </article>

      <section className="px-4 pb-24 sm:px-6">
        <div className="mx-auto max-w-2xl rounded-2xl border border-violet-400/25 p-8 text-center"
          style={{ background: "radial-gradient(120% 120% at 50% 0%, rgba(139,108,255,.14), rgba(11,16,32,0) 70%)" }}>
          <h2 className="text-2xl">Try the tutor on your own subject</h2>
          <p className="lede mx-auto mt-2 text-sm">Free to start, no card needed.</p>
          <Link href="/login?mode=signup&next=/dashboard" className="btn btn-primary mt-5">Start free</Link>
        </div>
      </section>
      <Footer />
    </div>
  );
}
