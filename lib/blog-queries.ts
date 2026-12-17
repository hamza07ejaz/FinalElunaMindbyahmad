import { supabaseAdmin } from "./supabase/admin";
import { CARD_FIELDS, type CardPost } from "../app/_components/PostCard";

/**
 * The queries that surround a post: what to read next, and what came before.
 *
 * Kept together and each wrapped so a failure returns nothing rather than
 * throwing. These sections are worth having and none of them is worth taking
 * the post down for — a reader who cannot see "related posts" has still got
 * the article they came for.
 */

async function safely<T>(what: string, fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    console.error(`${what} unavailable:`, (err as Error)?.message);
    return fallback;
  }
}

/**
 * Other posts worth reading, preferring ones that share a tag.
 *
 * Shared tags first because they are the only signal available without
 * building something that reads the text; the newest posts fill the row when
 * there are not enough, so the section never appears half empty.
 */
export async function relatedPosts(slug: string, tags: string[] | null, howMany = 3): Promise<CardPost[]> {
  return safely("related posts", async () => {
    const db = supabaseAdmin();
    const found: CardPost[] = [];
    const taken = new Set<string>([slug]);

    if (tags && tags.length > 0) {
      const { data } = await db.from("blog_posts").select(CARD_FIELDS)
        .eq("status", "published")
        .neq("slug", slug)
        .overlaps("tags", tags)
        .order("published_at", { ascending: false })
        .limit(howMany);

      for (const p of (data ?? []) as unknown as CardPost[]) {
        found.push(p);
        taken.add(p.slug);
      }
    }

    if (found.length < howMany) {
      // Ask for enough to cover the ones already taken, so a short row is not
      // caused by the filter below rather than by a short blog.
      const { data } = await db.from("blog_posts").select(CARD_FIELDS)
        .eq("status", "published")
        .neq("slug", slug)
        .order("published_at", { ascending: false })
        .limit(howMany + taken.size);

      for (const p of (data ?? []) as unknown as CardPost[]) {
        if (found.length >= howMany) break;
        if (taken.has(p.slug)) continue;
        found.push(p);
        taken.add(p.slug);
      }
    }

    return found;
  }, []);
}

export type Neighbour = { slug: string; title: string } | null;

/**
 * The posts either side of this one by publication date.
 *
 * "Newer" and "older" rather than "next" and "previous", which nobody agrees
 * on the direction of. Both queries run together because neither depends on
 * the other.
 */
export async function neighbours(publishedAt: string | null): Promise<{ newer: Neighbour; older: Neighbour }> {
  if (!publishedAt) return { newer: null, older: null };

  return safely("post neighbours", async () => {
    const db = supabaseAdmin();
    const one = (dir: "newer" | "older") =>
      db.from("blog_posts").select("slug,title")
        .eq("status", "published")
        [dir === "newer" ? "gt" : "lt"]("published_at", publishedAt)
        .order("published_at", { ascending: dir === "newer" })
        .limit(1)
        .maybeSingle()
        .then((r) => (r.data as Neighbour) ?? null);

    const [newer, older] = await Promise.all([one("newer"), one("older")]);
    return { newer, older };
  }, { newer: null, older: null });
}
