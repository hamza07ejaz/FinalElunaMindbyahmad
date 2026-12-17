-- ---------------------------------------------------------------------
-- Blog: search metadata, cover images, and addresses that survive a rename.
--
-- Safe to run more than once, and safe to run on a database with posts
-- already in it: every statement either adds something or leaves what is
-- there alone. Nothing is dropped and no existing row is rewritten.
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- 1. What search engines read.
--
-- Kept apart from title and excerpt on purpose. A headline is written to be
-- read above an article; a meta title is written to be picked out of a list of
-- ten search results. They are rarely the same sentence, and a blog that has
-- to choose one ends up serving both badly. Left empty, the post's own title
-- and excerpt stand in — see metaFor() in lib/blog.ts.
-- ---------------------------------------------------------------------
alter table public.blog_posts add column if not exists meta_title       text;
alter table public.blog_posts add column if not exists meta_description text;

-- ---------------------------------------------------------------------
-- 2. The cover image.
--
-- cover_alt is what a screen reader says and what search engines read; the
-- post page had alt="" hard-coded, which tells both of them the picture is
-- decoration. width and height are stored so the browser can reserve the right
-- space before the image arrives, instead of shoving the article down the page
-- when it lands.
-- ---------------------------------------------------------------------
alter table public.blog_posts add column if not exists cover_alt    text;
alter table public.blog_posts add column if not exists cover_width  integer;
alter table public.blog_posts add column if not exists cover_height integer;

-- ---------------------------------------------------------------------
-- 3. Addresses that outlive an edit.
--
-- Once a post is indexed and linked to, its URL stops being the author's to
-- change freely: editing a slug without this table turns every existing link
-- and every search result into a 404, which is the most expensive mistake
-- available on a blog. So an old slug is remembered and redirected instead.
--
-- The post page looks here when it finds nothing at the requested slug, and
-- sends a permanent redirect to wherever the post now lives.
-- ---------------------------------------------------------------------
create table if not exists public.blog_post_slugs (
  slug       text primary key,
  post_id    uuid not null references public.blog_posts(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists blog_post_slugs_post_idx on public.blog_post_slugs (post_id);

alter table public.blog_post_slugs enable row level security;
-- No policies: this is read through the server key only, like the posts table.

-- Remember the current address of every post that already exists, so that
-- posts published before today are protected by this from the first rename.
insert into public.blog_post_slugs (slug, post_id)
select slug, id from public.blog_posts
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------
-- 4. A public bucket for cover images.
--
-- Public, unlike the 'uploads' bucket: a cover has to be fetchable by any
-- browser and by the crawlers that build link previews, so a signed URL is
-- the wrong shape — it expires, and a social card would go blank. Study
-- material stays private in its own bucket; nothing here changes that.
--
-- 5 MB is generous for a cover and small enough that nobody can quietly park
-- a video in it. The mime list is the real guard: it is what stops the bucket
-- being used to serve HTML or scripts from the site's own origin.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'blog-media', 'blog-media', true, 5242880,
  array['image/jpeg','image/png','image/webp','image/avif','image/gif']
)
on conflict (id) do update set
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','image/avif','image/gif'];

-- Anyone may read a cover; only the server key may write one. Admin uploads go
-- through /api/admin/blog/upload, which checks the admin session first.
drop policy if exists "blog media public read" on storage.objects;
create policy "blog media public read" on storage.objects
  for select using (bucket_id = 'blog-media');

select 'blog seo ready' as status;
