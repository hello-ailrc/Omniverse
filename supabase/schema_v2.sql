-- Omniverse, version 2: articles with full formatting, pictures and page copies.
-- Paste this whole file into Supabase > SQL Editor > New query, then press Run.
-- Running it again later is safe. Tables from the first version are not touched.

create table if not exists public.articles (
  user_id    uuid    not null default auth.uid() references auth.users (id) on delete cascade,
  id         text    not null,
  title      text    not null default '',
  url        text,
  site       text,
  byline     text,
  excerpt    text,
  image      text,
  lang       text,
  published  text,
  saved_at   bigint  not null default 0,
  words      integer not null default 0,
  pos        integer not null default 0,
  blocks     jsonb   not null default '[]'::jsonb,
  issues     jsonb   not null default '[]'::jsonb, -- what may be missing from this save
  assets     jsonb   not null default '{}'::jsonb, -- picture address -> stored copy
  bytes      bigint  not null default 0,           -- storage used by the page copy and pictures
  content_at bigint  not null default 0,           -- when the text was last extracted (ms)
  deleted    boolean not null default false,
  updated_at bigint  not null default 0,           -- when a device last changed it (ms)
  synced_at  timestamptz not null default now(),   -- when the server last accepted a change
  primary key (user_id, id)
);

-- Added later: when an article was put in the archive (0 means still to read).
alter table public.articles add column if not exists archived_at bigint not null default 0;

create table if not exists public.article_marks (
  user_id      uuid    not null default auth.uid() references auth.users (id) on delete cascade,
  id           text    not null,
  doc_id       text    not null,
  block        integer not null, -- -1 when the marked text is no longer in the article
  start_offset integer not null,
  end_offset   integer not null,
  color        text    not null,
  style        text    not null,
  flag         boolean not null default false,
  note         text,
  text         text    not null default '',
  before       text,             -- nearby words, used to find the place again
  after        text,
  created_at   bigint  not null default 0,
  deleted      boolean not null default false,
  updated_at   bigint  not null default 0,
  synced_at    timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists articles_user_synced      on public.articles      (user_id, synced_at);
create index if not exists article_marks_user_synced on public.article_marks (user_id, synced_at);
create index if not exists article_marks_user_doc    on public.article_marks (user_id, doc_id);

-- The newest change wins: an older change arriving late from another device is ignored.
create or replace function public.omniverse_sync_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null;
  end if;
  new.synced_at := now();
  return new;
end;
$$;

drop trigger if exists articles_sync_stamp on public.articles;
create trigger articles_sync_stamp before insert or update on public.articles
  for each row execute function public.omniverse_sync_stamp();

drop trigger if exists article_marks_sync_stamp on public.article_marks;
create trigger article_marks_sync_stamp before insert or update on public.article_marks
  for each row execute function public.omniverse_sync_stamp();

-- Each signed-in person can only see and change their own rows.
alter table public.articles      enable row level security;
alter table public.article_marks enable row level security;

drop policy if exists "own articles" on public.articles;
create policy "own articles" on public.articles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "own article marks" on public.article_marks;
create policy "own article marks" on public.article_marks for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.articles, public.article_marks to authenticated;
revoke all on public.articles, public.article_marks from anon;

-- Private storage for page copies and pictures. Files live under a folder named after the user.
insert into storage.buckets (id, name, public) values ('library', 'library', false)
  on conflict (id) do nothing;

drop policy if exists "own library files" on storage.objects;
create policy "own library files" on storage.objects for all to authenticated
  using (bucket_id = 'library' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'library' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Let other devices hear about changes straight away.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'articles') then
    alter publication supabase_realtime add table public.articles;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'article_marks') then
    alter publication supabase_realtime add table public.article_marks;
  end if;
end;
$$;

-- Let the app see new columns at once.
notify pgrst, 'reload schema';
