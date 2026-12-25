-- Fresh Supabase project. This application has a single immutable pair of seats.
begin;
create table works(id text primary key,title text not null,author text not null,year int,genre text,language text);
create table editions(id text primary key,work_id text not null references works,format text not null check(format in ('epub','pdf')), unique(work_id,format));
create table book_sources(work_id text references works,provider text,url text not null,primary key(work_id,provider));
create table private_spaces(id int primary key check(id=1), edition text references editions);
insert into private_spaces values(1,null);
create table space_members(user_id uuid primary key references auth.users,space_id int not null default 1 references private_spaces,seat int unique not null check(seat in(1,2)));
create table profiles(user_id uuid primary key references space_members, name text not null check(length(trim(name)) between 1 and 45), welcomed boolean not null default false,prefs jsonb not null default '{}');
create table reading_sessions(user_id uuid primary key references space_members,edition text references editions, position jsonb, together boolean not null default false,updated_at timestamptz not null default now());
create table reader_progress(user_id uuid references space_members,edition text references editions, position jsonb not null,updated_at timestamptz not null default now(),primary key(user_id,edition));
create table bookmarks(id uuid primary key,user_id uuid not null references space_members,edition text not null references editions,position jsonb not null,created_at timestamptz not null default now());
create table highlights(like bookmarks including all,body text not null check(length(body) between 1 and 6000),foreign key(user_id) references space_members,foreign key(edition) references editions);
create table shelf(user_id uuid references space_members,work_id text references works,kind text check(kind in ('Saved','Favourites','Together')),created_at timestamptz default now(),primary key(user_id,work_id,kind));
create table messages(id uuid primary key,space_id int not null default 1 references private_spaces,user_id uuid not null references space_members,created_at timestamptz not null default clock_timestamp(),reply_to uuid references messages,body text check(length(body) between 1 and 6000),edition text references editions,position jsonb,audio_path text unique,duration int,
 check ((position is null)=(edition is null)),
 check ((body is not null and audio_path is null and duration is null) or
 (body is null and audio_path is not null and audio_path=user_id::text||'/'||id::text and duration is not null and duration between 1 and 180 and edition is null)));
create index conversation_time on messages(space_id,created_at desc);
create index replies on messages(reply_to);
create index saved_locations on bookmarks(user_id,edition);
create index saved_text on highlights(user_id,edition);
create index recent_reading on reader_progress(user_id,updated_at desc);
create schema if not exists btp_private;
revoke all on schema btp_private from public;
grant usage on schema btp_private to authenticated;
create function btp_private.member() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.space_members where user_id=(select auth.uid()) and space_id=1)
$$;
revoke all on function btp_private.member() from public;
grant execute on function btp_private.member() to authenticated;
do $$
declare t text;
begin
 foreach t in array array['works','editions','book_sources','private_spaces','space_members','profiles','reading_sessions','messages','bookmarks','highlights','reader_progress','shelf'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public, anon, authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  if t in ('bookmarks','highlights','reader_progress','shelf') then
   execute format('grant insert,update,delete on public.%I to authenticated',t);
   execute format('create policy own on public.%I for all to authenticated using (user_id=(select auth.uid()) and (select btp_private.member())) with check (user_id=(select auth.uid()) and (select btp_private.member()))',t);
  else
   execute format('create policy pair on public.%I for select to authenticated using ((select btp_private.member()))',t);
  end if;
 end loop;
end $$;
create policy shared_list on shelf for select to authenticated using(kind='Together' and (select btp_private.member()));
grant update(name,welcomed,prefs) on profiles to authenticated;
create policy edit_self on profiles for update to authenticated using(user_id=(select auth.uid()) and (select btp_private.member())) with check(user_id=(select auth.uid()));
grant update(edition) on private_spaces to authenticated;
create policy select_book on private_spaces for update to authenticated using((select btp_private.member())) with check(id=1);
grant insert,update on reading_sessions to authenticated;
create policy my_activity on reading_sessions for all to authenticated using(user_id=(select auth.uid()) and (select btp_private.member())) with check(user_id=(select auth.uid()) and (select btp_private.member()));
grant insert(id,user_id,body,reply_to,edition,position,audio_path,duration) on messages to authenticated;
create policy send on messages for insert to authenticated with check(user_id=(select auth.uid()) and (select btp_private.member()));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('voice','voice',false,10485760,array['audio/webm','audio/mp4','audio/ogg','audio/aac']);
create policy hear on storage.objects for select to authenticated using(bucket_id='voice' and (select btp_private.member()));
create policy record_voice on storage.objects for insert to authenticated with check(bucket_id='voice' and (select btp_private.member()) and split_part(name,'/',1)=(select auth.uid())::text and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}$');
create policy remove_unsent on storage.objects for delete to authenticated using(bucket_id='voice' and (select btp_private.member()) and split_part(name,'/',1)=(select auth.uid())::text and not exists(select 1 from public.messages m where m.audio_path=objects.name));
-- Private Realtime subscription. Message data comes from RLS-filtered Postgres Changes.
create policy library_topic on realtime.messages for select to authenticated
 using ((select realtime.topic())='library' and (select btp_private.member()));
alter publication supabase_realtime add table public.messages,public.reading_sessions,public.private_spaces,public.shelf,public.profiles;
commit;
