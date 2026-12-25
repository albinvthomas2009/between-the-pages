import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
test('two seats, private notes, shared messages, storage and outsider denial', async () => {
  const db = new PGlite()
  await db.exec(`create role authenticated;create role anon;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;grant usage on schema auth to authenticated;
 create schema storage; create table storage.buckets(id text,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant select,insert,delete on storage.objects to authenticated;create schema realtime; create table realtime.messages(id int);create function realtime.topic() returns text language sql as $$select 'library'::text$$;create publication supabase_realtime;`)
  for (const file of ['schema', 'catalog'])
    await db.exec(readFileSync('supabase/' + file + '.sql', 'utf8'))
  const [a, b, c] = [1, 2, 3].map(
    (n) => '00000000-0000-4000-8000-00000000000' + n,
  )
  await db.exec(
    `insert into auth.users values ('${a}'),('${b}'),('${c}');insert into space_members(user_id,seat) values ('${a}',1),('${b}',2);insert into profiles(user_id,name) values ('${a}','A'),('${b}','B')`,
  )
  await assert.rejects(
    db.exec(`insert into space_members(user_id,seat) values ('${c}',3)`),
  )
  const act = (id) => db.exec(`set role authenticated;set test.uid='${id}'`)
  const count = async (t) => (await db.query('select * from ' + t)).rows.length
  await act(a)
  await db.exec(
    `insert into reader_progress values('${a}','11.epub','{}');insert into messages(id,user_id,body) values ('${c}','${a}','hello');insert into storage.objects values('voice','${a}/${b}');insert into shelf values('${a}','11','Saved'),('${a}','11','Together')`,
  )
  await db.exec('reset role')
  const upgrade = readFileSync('supabase/expand.sql', 'utf8')
  await db.exec(upgrade)
  await db.exec(upgrade)
  await act(a)
  assert.equal(await count('works'), 12)
  assert.equal(await count('editions'), 24)
  assert.equal(await count('reader_progress'), 1)
  await db.exec(
    `insert into reader_progress values('${a}','se35.epub','{}');insert into bookmarks values('${a}','${a}','pg120.pdf','{}');insert into messages(id,user_id,body,edition,position) values ('${b}','${a}','quote','se35.epub','{}');update private_spaces set edition='pg120.pdf'`,
  )
  await act(b)
  assert.equal(await count('bookmarks'), 0)
  assert.equal(await count('messages'), 2)
  assert.equal(await count('reader_progress'), 0)
  assert.equal(await count('shelf'), 1)
  assert.equal(await count('storage.objects'), 1)
  await assert.rejects(
    db.exec(
      `insert into messages(id,user_id,body) values ('${a}','${a}','forged')`,
    ),
  )
  await assert.rejects(
    db.exec(`insert into storage.objects values('voice','${a}/${c}')`),
  )
  await act(c)
  for (const t of [
    'profiles',
    'space_members',
    'messages',
    'storage.objects',
    'shelf',
    'works',
  ])
    assert.equal(await count(t), 0)
  await assert.rejects(
    db.exec(
      `insert into messages(id,user_id,body) values ('${a}','${c}','intrusion')`,
    ),
  )
  await db.close()
})
