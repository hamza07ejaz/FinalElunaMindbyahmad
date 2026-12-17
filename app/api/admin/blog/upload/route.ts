import { NextResponse } from "next/server";
import { supabaseAdmin } from "../../../../../lib/supabase/admin";
import { logAdmin } from "../../../../../lib/auth";
import { adminOrFail } from "../../_helpers";
import { imageSize, slugify } from "../../../../../lib/blog";

export const dynamic = "force-dynamic";

/** Matches the bucket's own ceiling in 017_blog_seo.sql. */
const MAX_BYTES = 5 * 1024 * 1024;

/**
 * What a cover may be.
 *
 * Checked here as well as on the bucket, because the bucket's list is the last
 * line and this one produces a readable message instead of a storage error.
 * SVG is deliberately absent: it is a document that can carry script, and this
 * bucket is served publicly.
 */
const ALLOWED: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
};

/**
 * Store a cover image for a post.
 *
 * The file goes straight into a public bucket and the post keeps only the URL,
 * so the image is served by storage rather than through this application. The
 * admin session is checked before anything is read: the gate is the whole
 * reason this route exists rather than letting the browser upload directly.
 */
export async function POST(req: Request) {
  const gate = await adminOrFail(req, "blog");
  if (!gate.ok) return gate.res;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "That upload could not be read." }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Choose an image to upload." }, { status: 400 });
  }

  const ext = ALLOWED[file.type];
  if (!ext) {
    return NextResponse.json(
      { error: "That file is not an image we can use. JPEG, PNG, WebP, AVIF or GIF." },
      { status: 415 },
    );
  }

  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: `That image is ${(file.size / 1048576).toFixed(1)} MB. The limit is 5 MB.` },
      { status: 413 },
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const size = imageSize(bytes, file.type);

  /*
   * A readable name, then a short random tail.
   *
   * The name is taken from the file the admin chose, so the stored object is
   * recognisable in the Supabase dashboard and the URL says something about
   * the picture — which is itself worth a little for image search. The tail
   * keeps two posts that both upload "cover.jpg" from colliding, and keeps a
   * replaced cover from being served from cache under its old URL.
   */
  const stem = slugify(file.name.replace(/\.[^.]+$/, "")).slice(0, 40) || "cover";
  const path = `${new Date().getFullYear()}/${stem}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const db = supabaseAdmin();
  const { error } = await db.storage.from("blog-media").upload(path, bytes, {
    contentType: file.type,
    // A year: the random tail means a changed picture is a new URL anyway.
    cacheControl: "31536000",
    upsert: false,
  });

  if (error) {
    console.error("blog cover upload failed:", error.message);
    const missing = /bucket/i.test(error.message) && /not found|does not exist/i.test(error.message);
    return NextResponse.json(
      {
        error: missing
          ? "The blog-media bucket is missing. Run supabase/017_blog_seo.sql."
          : "Could not store that image.",
      },
      { status: 500 },
    );
  }

  const { data: pub } = db.storage.from("blog-media").getPublicUrl(path);

  await logAdmin(gate.admin, "blog.cover.upload", path, { bytes: file.size });

  return NextResponse.json({
    ok: true,
    url: pub.publicUrl,
    width: size?.width ?? null,
    height: size?.height ?? null,
  });
}
