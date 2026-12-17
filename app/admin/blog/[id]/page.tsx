"use client";
import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { Icon } from "../../../_components/Icon";
import { Markdown } from "../../../_components/Markdown";
import { Card, Field, Loading, Page, Pill, useToast } from "../../ui";

type Post = {
  id: string; slug: string; title: string; excerpt: string | null; content: string;
  cover_url: string | null; cover_alt: string | null;
  cover_width: number | null; cover_height: number | null;
  meta_title: string | null; meta_description: string | null;
  tags: string[]; status: string; published_at: string | null;
};

/** What Google shows before it cuts a result off. */
const META_TITLE_BEST = 60;
const META_DESC_BEST = 155;

/** A live character count that warns before search results truncate. */
function Counter({ value, best }: { value: string; best: number }) {
  const n = value.length;
  const tone = n === 0 ? "text-muted" : n > best ? "text-amber-300" : "text-emerald-300/80";
  return (
    <span className={`text-xs ${tone}`}>
      {n}/{best}{n > best ? " — may be cut off in search results" : ""}
    </span>
  );
}

export default function BlogEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [p, setP] = useState<Post | null>(null);
  const [tags, setTags] = useState("");
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [uploading, setUploading] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const { toast, toastNode } = useToast();

  /**
   * Wrap whatever is selected in the body with a piece of markdown.
   *
   * Works on the selection rather than appending at the end, and puts the
   * cursor where the next thing to type goes — inside the brackets of a new
   * link, or after the inserted text. Writing markdown by hand is fine until
   * it is a link, which is the one construct that silently renders as its own
   * source when it is slightly wrong.
   */
  function wrapSelection(kind: "link" | "bold" | "heading") {
    const el = bodyRef.current;
    if (!el) return;

    const { selectionStart: from, selectionEnd: to } = el;
    const chosen = el.value.slice(from, to);

    let inserted: string;
    let caret: number;
    if (kind === "link") {
      inserted = `[${chosen || "link text"}](/)`;
      // Just after the opening bracket of the address, ready for the URL.
      caret = from + inserted.length - 1;
    } else if (kind === "bold") {
      inserted = `**${chosen || "bold text"}**`;
      caret = from + inserted.length;
    } else {
      // A heading only makes sense at the start of its own line.
      const atLineStart = from === 0 || el.value[from - 1] === "\n";
      inserted = `${atLineStart ? "" : "\n\n"}## ${chosen || "Heading"}`;
      caret = from + inserted.length;
    }

    const next = el.value.slice(0, from) + inserted + el.value.slice(to);
    edit({ content: next });

    // After React has written the new value back into the textarea.
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  }

  /**
   * Send a chosen picture to storage and keep the URL it comes back with.
   *
   * The file goes through an admin route rather than straight to the bucket,
   * so the session is checked before anything is written, and the real
   * dimensions come back with it — those are what let the reader's browser
   * reserve the right space instead of the article jumping when the cover
   * lands.
   */
  async function uploadCover(file: File) {
    setUploading(true);
    try {
      const data = new FormData();
      data.append("file", file);
      const r = await fetch(`/api/admin/blog/upload`, { method: "POST", body: data });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast(j.error || "Could not upload that image.", true); return; }
      edit({ cover_url: j.url, cover_width: j.width ?? null, cover_height: j.height ?? null });
      toast("Image uploaded. Save the post to keep it.");
    } catch {
      toast("Network problem. The image was not uploaded.", true);
    } finally {
      setUploading(false);
    }
  }

  useEffect(() => {
    fetch(`/api/admin/blog/${id}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { if (j.post) { setP(j.post); setTags((j.post.tags ?? []).join(", ")); } else toast(j.error || "Post not found.", true); })
      .catch(() => toast("Could not load the post.", true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // warn before losing unsaved work
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const edit = (patch: Partial<Post>) => { setP((cur) => (cur ? { ...cur, ...patch } : cur)); setDirty(true); };

  async function save(status?: "draft" | "published") {
    if (!p) return;
    setSaving(true);
    try {
      const r = await fetch(`/api/admin/blog/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: p.title, excerpt: p.excerpt ?? "", content: p.content,
          slug: p.slug,
          coverUrl: p.cover_url ?? "", coverAlt: p.cover_alt ?? "",
          coverWidth: p.cover_width ?? 0, coverHeight: p.cover_height ?? 0,
          metaTitle: p.meta_title ?? "", metaDescription: p.meta_description ?? "",
          tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
          ...(status ? { status } : {}),
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast(j.error || "Could not save.", true); return; }
      if (status) edit({ status });
      setDirty(false);
      toast(status === "published" ? "Published. It is live on /blog now." : status === "draft" ? "Moved back to draft." : "Saved.");
    } catch { toast("Network problem. Nothing was saved.", true); }
    finally { setSaving(false); }
  }

  if (!p) return <Page title="Post"><Loading rows={5} /></Page>;

  return (
    <Page
      title={p.title || "Untitled post"}
      sub={`/blog/${p.slug}`}
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/blog" className="btn btn-ghost btn-sm">← All posts</Link>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPreview((v) => !v)}>
            <Icon name={preview ? "edit" : "eye"} size={14} /> {preview ? "Edit" : "Preview"}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={saving} onClick={() => save()}>
            {saving ? <span className="spinner" /> : <Icon name="save" size={14} />} Save
          </button>
          {p.status === "published" ? (
            <button type="button" className="btn btn-ghost btn-sm" disabled={saving} onClick={() => save("draft")}>Unpublish</button>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={() => save("published")}>Publish</button>
          )}
        </div>
      }
    >
      {toastNode}
      <div className="mb-4 flex items-center gap-2">
        <Pill tone={p.status === "published" ? "live" : "draft"}>{p.status === "published" ? "Live" : "Draft"}</Pill>
        {dirty && <span className="text-xs text-lamp">Unsaved changes</span>}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <Card>
          {preview ? (
            <article>
              <h1 className="font-display text-3xl text-paper">{p.title}</h1>
              {p.excerpt && <p className="lede mt-2">{p.excerpt}</p>}
              <div className="mt-6"><Markdown text={p.content || "_Nothing written yet._"} /></div>
            </article>
          ) : (
            <div className="space-y-4">
              <Field label="Title"><input className="input !text-lg" value={p.title} onChange={(e) => edit({ title: e.target.value })} /></Field>
              <Field label="Excerpt" hint="shown on the blog list"><textarea className="input !min-h-0" rows={2} value={p.excerpt ?? ""} onChange={(e) => edit({ excerpt: e.target.value })} /></Field>
              <Field label="Body" hint="Markdown: ## heading, **bold**, - list, [text](/page)">
                {/*
                  * A link button, because the markdown for a link is the one
                  * piece of syntax people reliably get wrong, and a link
                  * written wrongly renders as its own source text.
                  */}
                <div className="mb-2 flex flex-wrap gap-2">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => wrapSelection("link")}>
                    <Icon name="globe" size={13} /> Link
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => wrapSelection("bold")}>Bold</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => wrapSelection("heading")}>Heading</button>
                </div>
                <textarea
                  ref={bodyRef}
                  className="input font-mono !text-[0.85rem]"
                  rows={20}
                  value={p.content}
                  onChange={(e) => edit({ content: e.target.value })}
                  placeholder={"## How to study for finals\n\nStart with **active recall**:\n\n- Close the book\n- Write what you remember\n\nSee our [pricing](/pricing) or [the study](https://example.com)."}
                />
                <p className="mt-2 text-xs text-muted">
                  Links: <code>[text](/pricing)</code> for a page on this site, <code>[text](#heading)</code> to jump
                  within the post, <code>[text](https://…)</code> for elsewhere.
                </p>
              </Field>
            </div>
          )}
        </Card>

        <aside className="space-y-5">
          <Card>
            <h2 className="mb-3 font-display text-base text-paper">Address</h2>
            <Field
              label="URL"
              hint={p.status === "published" ? "changing this redirects the old address" : "lowercase letters, numbers, hyphens"}
            >
              <div className="flex items-center gap-1">
                <span className="shrink-0 text-xs text-muted">/blog/</span>
                <input
                  className="input"
                  value={p.slug}
                  onChange={(e) => edit({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-{2,}/g, "-") })}
                  placeholder="how-to-study-for-finals"
                />
              </div>
            </Field>
            {/*
              * Said plainly, because it is the one edit on this page that can
              * cost traffic. The old address keeps working — it redirects —
              * but a reader who sees no warning has no way to know that.
              */}
            {p.status === "published" && (
              <p className="mt-2 text-xs text-muted">
                The old URL will redirect here, so existing links keep working.
              </p>
            )}
          </Card>

          <Card>
            <h2 className="mb-1 font-display text-base text-paper">Search appearance</h2>
            <p className="mb-3 text-xs text-muted">Left empty, the title and excerpt above are used.</p>
            <div className="space-y-4">
              <Field label="Meta title" hint="the headline in Google, not on the page">
                <input className="input" value={p.meta_title ?? ""} onChange={(e) => edit({ meta_title: e.target.value })} placeholder={p.title} maxLength={70} />
                <div className="mt-1"><Counter value={p.meta_title ?? ""} best={META_TITLE_BEST} /></div>
              </Field>
              <Field label="Meta description" hint="the grey text under the link">
                <textarea className="input !min-h-0" rows={3} value={p.meta_description ?? ""} onChange={(e) => edit({ meta_description: e.target.value })} placeholder={p.excerpt ?? "What someone searching would want to read."} maxLength={200} />
                <div className="mt-1"><Counter value={p.meta_description ?? ""} best={META_DESC_BEST} /></div>
              </Field>
            </div>
          </Card>

          <Card>
            <h2 className="mb-3 font-display text-base text-paper">Cover image</h2>
            <div className="space-y-4">
              <label className={`btn btn-ghost btn-sm w-full justify-center ${uploading ? "pointer-events-none opacity-60" : "cursor-pointer"}`}>
                {uploading ? <span className="spinner" /> : <Icon name="image" size={14} />}
                {uploading ? "Uploading…" : p.cover_url ? "Replace image" : "Upload image"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => {
                    // Read the file out before clearing the input: the list is
                    // live, and emptying it first leaves nothing to upload.
                    const chosen = e.target.files?.[0];
                    e.target.value = "";
                    if (chosen) void uploadCover(chosen);
                  }}
                />
              </label>
              <p className="text-xs text-muted">JPEG, PNG, WebP, AVIF or GIF. Up to 5 MB. 1600×900 or wider reads best.</p>

              <Field label="Or paste a URL">
                <input className="input" value={p.cover_url ?? ""} onChange={(e) => edit({ cover_url: e.target.value, cover_width: null, cover_height: null })} placeholder="https://…" />
              </Field>

              {/*
                * Not optional in practice: this is what a screen reader reads
                * out and what image search indexes. The post page falls back
                * to the title, which is better than nothing but describes the
                * article rather than the picture.
                */}
              <Field label="Image description" hint="what the picture shows, for screen readers and image search">
                <input className="input" value={p.cover_alt ?? ""} onChange={(e) => edit({ cover_alt: e.target.value })} placeholder="A desk with open notes and a laptop" maxLength={200} />
              </Field>

              {p.cover_url && (
                <div>
                  {/* The admin's own preview of an arbitrary URL; next/image is
                      for the public pages, where the host is known. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.cover_url} alt="Cover preview" className="w-full rounded-xl border border-white/10" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                  {p.cover_width && p.cover_height ? (
                    <p className="mt-2 text-xs text-muted">{p.cover_width} × {p.cover_height}</p>
                  ) : (
                    <p className="mt-2 text-xs text-muted">Size unknown — the page will assume 16:9.</p>
                  )}
                </div>
              )}
            </div>
          </Card>

          <Card>
            <h2 className="mb-3 font-display text-base text-paper">Post settings</h2>
            <Field label="Tags" hint="comma separated"><input className="input" value={tags} onChange={(e) => { setTags(e.target.value); setDirty(true); }} placeholder="study tips, exams" /></Field>
            {p.published_at && <p className="mt-4 text-xs text-muted">First published {new Date(p.published_at).toLocaleDateString()}</p>}
          </Card>
        </aside>
      </div>
    </Page>
  );
}
