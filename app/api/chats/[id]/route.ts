import { NextResponse } from "next/server";
import { requireUser } from "../../../../lib/auth";
import { supabaseAdmin } from "../../../../lib/supabase/admin";
import { decodeCursor, olderThan, pageOf, pageSize } from "../../../../lib/chat-history";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

type Row = { id: string; role: string; content: string; created_at: string; uploads?: unknown };

/** The file a question was about, however the join came back. */
function fileOf(m: Row): string | null {
  const up = m.uploads as { file_name: string } | { file_name: string }[] | null | undefined;
  if (!up) return null;
  return (Array.isArray(up) ? up[0]?.file_name : up.file_name) ?? null;
}

/**
 * One page of a conversation, newest page first.
 *
 * This used to return up to five hundred messages in a single response. The
 * page then had to parse and lay out every one of them before it could be
 * used, so a student who had been talking to it for a term waited seconds and
 * held a document with tens of thousands of nodes in it. Now the newest thirty
 * arrive and the rest are fetched as they are scrolled back to, which keeps
 * the opening cost the same in February as it was in September.
 */
export async function GET(req: Request, { params }: Ctx) {
  const auth = await requireUser(req);
  if (!auth) return NextResponse.json({ error: "Please log in." }, { status: 401 });
  const { id } = await params;
  const db = supabaseAdmin();

  const url = new URL(req.url);
  const limit = pageSize(url.searchParams.get("limit"));
  const before = decodeCursor(url.searchParams.get("before"));

  const { data: chat } = await db.from("chats").select("id,title").eq("id", id).eq("user_id", auth.user.id).maybeSingle();
  if (!chat) return NextResponse.json({ error: "Chat not found." }, { status: 404 });

  /**
   * Newest-first, and one row more than the page holds so "is there more?"
   * costs nothing extra. The join on uploads lets a reopened chat still show
   * which file a question was about; where migration 006 has not been run the
   * column does not exist, so the plain history is read instead rather than
   * failing the page.
   */
  const query = (withFile: boolean) => {
    let q = db.from("chat_messages")
      .select(withFile ? "id,role,content,created_at,uploads(file_name)" : "id,role,content,created_at")
      .eq("chat_id", id);
    if (before) q = q.or(olderThan(before));
    return q
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit + 1);
  };

  let rows: Row[];
  const joined = await query(true);
  if (joined.error) {
    console.error("chat history join unavailable:", joined.error.message);
    const plain = await query(false);
    rows = (plain.data ?? []) as unknown as Row[];
  } else {
    rows = (joined.data ?? []) as unknown as Row[];
  }

  const page = pageOf(rows, limit);
  return NextResponse.json({
    chat,
    messages: page.messages.map((m) => ({
      id: m.id, role: m.role, content: m.content, created_at: m.created_at, file: fileOf(m),
    })),
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  });
}

export async function DELETE(req: Request, { params }: Ctx) {
  const auth = await requireUser(req);
  if (!auth) return NextResponse.json({ error: "Please log in." }, { status: 401 });
  const { id } = await params;
  const { error } = await supabaseAdmin().from("chats").delete().eq("id", id).eq("user_id", auth.user.id);
  if (error) return NextResponse.json({ error: "Could not delete." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
