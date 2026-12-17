import { NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../../lib/supabase/admin";
import { logAdmin } from "../../../../../lib/auth";
import { adminOrFail, body, str } from "../../_helpers";
import { slugLooksRight } from "../../../../../lib/blog";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const gate = await adminOrFail(req, "blog");
  if (!gate.ok) return gate.res;
  const { id } = await params;

  const { data } = await supabaseAdmin().from("blog_posts").select("*").eq("id", id).maybeSingle();
  if (!data) return NextResponse.json({ error: "Post not found." }, { status: 404 });
  return NextResponse.json({ post: data });
}

export async function PATCH(req: Request, { params }: Ctx) {
  const gate = await adminOrFail(req, "blog");
  if (!gate.ok) return gate.res;
  const { id } = await params;
  const b = await body(req);
  const db = supabaseAdmin();

  const { data: existing } = await db.from("blog_posts").select("id,slug,status,published_at").eq("id", id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "Post not found." }, { status: 404 });

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof b.title === "string") patch.title = str(b.title, 160);
  if (typeof b.excerpt === "string") patch.excerpt = str(b.excerpt, 300);
  if (typeof b.content === "string") patch.content = b.content.slice(0, 100_000);
  if (typeof b.coverUrl === "string") patch.cover_url = str(b.coverUrl, 500);
  if (Array.isArray(b.tags)) patch.tags = (b.tags as unknown[]).map((t) => str(t, 30)).filter(Boolean).slice(0, 6);

  // Written for search results rather than for the top of the article; see
  // metaFor() in lib/blog.ts for what happens when they are left empty.
  if (typeof b.metaTitle === "string") patch.meta_title = str(b.metaTitle, 70) || null;
  if (typeof b.metaDescription === "string") patch.meta_description = str(b.metaDescription, 200) || null;

  // What a screen reader says, and what image search reads.
  if (typeof b.coverAlt === "string") patch.cover_alt = str(b.coverAlt, 200) || null;
  if (typeof b.coverWidth === "number") patch.cover_width = Math.round(b.coverWidth) || null;
  if (typeof b.coverHeight === "number") patch.cover_height = Math.round(b.coverHeight) || null;

  /*
   * Changing the address of a published post.
   *
   * Refused rather than quietly corrected: someone who types a slug means it,
   * and rewriting it silently is how a link that has already been shared stops
   * matching. The old address is kept in blog_post_slugs and redirected, so
   * renaming a post that is already indexed costs nothing.
   */
  let renamedFrom: string | null = null;
  const wantedSlug = str(b.slug, 70);
  if (wantedSlug && wantedSlug !== existing.slug) {
    if (!slugLooksRight(wantedSlug)) {
      return NextResponse.json(
        { error: "A URL may use lowercase letters, numbers and single hyphens only." },
        { status: 400 },
      );
    }

    const { data: clash } = await db.from("blog_posts").select("id").eq("slug", wantedSlug).maybeSingle();
    if (clash && clash.id !== id) {
      return NextResponse.json({ error: "Another post already uses that URL." }, { status: 409 });
    }

    // A slug this post used before is its own to take back; one belonging to a
    // different post would hijack that post's redirects.
    const { data: history } = await db.from("blog_post_slugs").select("post_id").eq("slug", wantedSlug).maybeSingle();
    if (history && history.post_id !== id) {
      return NextResponse.json({ error: "That URL used to belong to another post." }, { status: 409 });
    }

    patch.slug = wantedSlug;
    renamedFrom = existing.slug;
  }
  if (b.status === "draft" || b.status === "published") {
    patch.status = b.status;
    // stamp the publish date the first time it goes live, and keep it afterwards
    if (b.status === "published" && !existing.published_at) patch.published_at = new Date().toISOString();
  }

  const { error } = await db.from("blog_posts").update(patch).eq("id", id);
  if (error) {
    console.error("blog save failed:", error.message);
    // A column the migration adds is the likeliest cause on a database that is
    // a step behind, and "could not save" would send them hunting in the wrong
    // place entirely.
    const behind = /column .* does not exist/i.test(error.message);
    return NextResponse.json(
      { error: behind ? "This database is missing the blog SEO columns. Run supabase/017_blog_seo.sql." : "Could not save the post." },
      { status: 500 },
    );
  }

  /*
   * Remember both addresses once a rename has actually been stored.
   *
   * Recorded after the update rather than before, so a failed save never
   * leaves a redirect pointing at a slug the post does not have. The new slug
   * goes in too: it is what makes the post's current address survive a second
   * rename, and later a rename back.
   */
  if (renamedFrom) {
    const { error: trail } = await db.from("blog_post_slugs")
      .upsert([{ slug: renamedFrom, post_id: id }, { slug: patch.slug as string, post_id: id }], { onConflict: "slug" });
    // The post is saved either way; a missing redirect is worth a log, not a
    // failed request that would tempt them to save again.
    if (trail) console.error("blog slug history not recorded:", trail.message);
  }

  await logAdmin(gate.admin, "blog.update", (patch.slug as string) ?? existing.slug, {
    status: patch.status ?? existing.status,
    ...(renamedFrom ? { renamedFrom } : {}),
  });
  return NextResponse.json({ ok: true, slug: (patch.slug as string) ?? existing.slug });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const gate = await adminOrFail(req, "blog");
  if (!gate.ok) return gate.res;
  const { id } = await params;

  const db = supabaseAdmin();
  const { data: existing } = await db.from("blog_posts").select("slug").eq("id", id).maybeSingle();
  const { error } = await db.from("blog_posts").delete().eq("id", id);
  if (error) return NextResponse.json({ error: "Could not delete the post." }, { status: 500 });

  await logAdmin(gate.admin, "blog.delete", existing?.slug ?? id);
  return NextResponse.json({ ok: true });
}
