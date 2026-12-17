import { supabaseAdmin } from "../../../lib/supabase/admin";
import { getSettings } from "../../../lib/settings";
import { siteUrl } from "../../../lib/site";
import { metaFor } from "../../../lib/blog";

export const revalidate = 3600;

/**
 * The RSS feed.
 *
 * Still the way readers, aggregators and a good deal of automation subscribe
 * to a blog, and it costs one route. Served at /blog/feed.xml and linked from
 * the document head so a reader's extension finds it on its own.
 */

/** XML has five characters that cannot appear as text. */
function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET() {
  const base = siteUrl();
  const { branding, flags } = await getSettings();

  if (!flags.blogEnabled) {
    return new Response("Not found", { status: 404 });
  }

  let posts: Record<string, string | null>[] = [];
  try {
    const { data } = await supabaseAdmin()
      .from("blog_posts")
      .select("slug,title,excerpt,meta_title,meta_description,cover_url,published_at,author_name")
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .limit(50);
    posts = (data ?? []) as Record<string, string | null>[];
  } catch (err) {
    // An empty feed is a valid feed. Returning 500 would make a subscriber's
    // reader back off and eventually drop the feed altogether.
    console.error("feed unavailable:", (err as Error)?.message);
  }

  const items = posts.map((p) => {
    const meta = metaFor(p as never, branding.siteName);
    const url = `${base}/blog/${p.slug}`;
    return [
      "    <item>",
      `      <title>${esc(meta.title)}</title>`,
      `      <link>${esc(url)}</link>`,
      // A reader keeps items by guid, so it has to be stable and unique. The
      // URL serves, and isPermaLink tells the reader it can be opened.
      `      <guid isPermaLink="true">${esc(url)}</guid>`,
      `      <description>${esc(meta.description)}</description>`,
      p.published_at ? `      <pubDate>${new Date(p.published_at).toUTCString()}</pubDate>` : "",
      p.author_name ? `      <dc:creator>${esc(p.author_name)}</dc:creator>` : "",
      p.cover_url ? `      <enclosure url="${esc(p.cover_url)}" type="image/jpeg" />` : "",
      "    </item>",
    ].filter(Boolean).join("\n");
  });

  const newest = posts[0]?.published_at;

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">',
    "  <channel>",
    `    <title>${esc(branding.siteName)} blog</title>`,
    `    <link>${esc(`${base}/blog`)}</link>`,
    `    <description>${esc(`Study notes and product news from ${branding.siteName}.`)}</description>`,
    "    <language>en</language>",
    // Points a reader at the feed's own address, which is how it knows where
    // to come back to if the file is copied or proxied.
    `    <atom:link href="${esc(`${base}/blog/feed.xml`)}" rel="self" type="application/rss+xml" />`,
    newest ? `    <lastBuildDate>${new Date(newest).toUTCString()}</lastBuildDate>` : "",
    ...items,
    "  </channel>",
    "</rss>",
  ].filter(Boolean).join("\n");

  return new Response(xml, {
    headers: {
      "content-type": "application/rss+xml; charset=utf-8",
      // Readers poll; an hour at the edge keeps that off the database without
      // making a new post wait noticeably long to appear.
      "cache-control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
