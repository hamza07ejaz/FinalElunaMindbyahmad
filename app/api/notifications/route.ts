import { NextResponse } from "next/server";
import { requireUser } from "../../../lib/auth";
import { supabaseAdmin } from "../../../lib/supabase/admin";
import { notificationFilter } from "../../../lib/notifications";

/**
 * The bell.
 *
 * One endpoint serves both places the bell appears. The caller says which one
 * it is asking from; the session decides whether it may. Asking for the
 * operator list is therefore not something a student can do by editing a query
 * string — see notificationFilter, which only ever narrows.
 */

export const dynamic = "force-dynamic";

const LIMIT = 20;

export async function GET(req: Request) {
  const auth = await requireUser(req);
  if (!auth) return NextResponse.json({ error: "Please log in." }, { status: 401 });

  const db = supabaseAdmin();
  const filter = notificationFilter({
    requested: new URL(req.url).searchParams.get("audience"),
    userId: auth.user.id,
    isAdmin: auth.role === "admin",
  });

  try {
    const { data, error } = await db
      .from("notifications")
      .select("id,kind,title,body,href,read_at,created_at")
      .or(filter)
      .order("created_at", { ascending: false })
      .limit(LIMIT);

    if (error) throw new Error(error.message);

    const items = data ?? [];
    return NextResponse.json({
      items,
      unread: items.filter((n) => !n.read_at).length,
    });
  } catch (err) {
    // A missing table means the migration has not been run. The bell showing
    // nothing is a better outcome than every page erroring.
    console.error("notifications read failed:", (err as Error)?.message);
    return NextResponse.json({ items: [], unread: 0 });
  }
}

/** Mark one as read, or all of them. */
export async function POST(req: Request) {
  const auth = await requireUser(req);
  if (!auth) return NextResponse.json({ error: "Please log in." }, { status: 401 });

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* an empty body means "all" */ }

  const id = typeof body.id === "string" ? body.id : "";
  const db = supabaseAdmin();

  // Scoped to what this caller may touch from where they are asking, so
  // "mark all read" in the study dashboard does not silently clear the
  // operator's queue of signups and payments.
  const filter = notificationFilter({
    requested: typeof body.audience === "string" ? body.audience : null,
    userId: auth.user.id,
    isAdmin: auth.role === "admin",
  });

  try {
    let q = db.from("notifications").update({ read_at: new Date().toISOString() })
      .is("read_at", null).or(filter);

    if (id) q = q.eq("id", id);

    const { error } = await q;
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("notifications update failed:", (err as Error)?.message);
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
