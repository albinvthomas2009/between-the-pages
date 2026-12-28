import {test} from 'node:test'
import assert from 'node:assert/strict'
import {privateDelivery,project} from '../src/catalog/private.ts'
import pins from '../book-manifest.json' with {type:'json'}
import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import pilot from '../pilot/catalogue.json' with {type:'json'}
import {books} from '../src/catalog/registry.ts'
const files=new Map([['11.epub',readFileSync('public/books/11.epub')]])
const mappings=pins.map(({id,object_key,byte_count,sha256})=>({edition_id:id,object_key,byte_count,sha256,active:true}))
const key='sb_publishable_offline'
const mime=id=>id.endsWith('.pdf')?'application/pdf':'application/epub+zip'
function response(url,body,type,status=200) {
  const r=new Response(body,{headers:{'content-type':type},status})
  Object.defineProperty(r,'url',{value:url})
  return r
}
test('production inventory has 37 works and exactly 49 distinct, approved keys',async t=>{
 const ids=[...books.flatMap(b=>b.editions.map(e=>e.id)),...pilot.map(b=>b.id+'.epub')]
 assert.equal(books.length+pilot.length,37)
 assert.equal(new Set(ids).size,49)
 assert.equal(new Set(pins.map(p=>p.object_key)).size,49)
 assert.deepEqual(ids.sort(),pins.map(p=>p.id).sort())
 for(const b of pilot)assert.equal(pins.find(p=>p.id===b.id+'.epub').sha256,b.digest)
 const api=privateDelivery(key,async()=>'test')
 const urls=[]
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
   urls.push(url)
   assert.equal(opts.headers.Authorization,'Bearer test')
   assert.equal(opts.redirect,'error')
   assert.equal(opts.cache,'no-store')
   if(url.startsWith(project+'/rest/v1/edition_delivery?')){
     const filter=new URL(url).searchParams.get('edition_id')
     return response(url,JSON.stringify(mappings.filter(m=>!filter||filter==='eq.'+m.edition_id)),'application/json')
   }
   return response(url,files.get('11.epub'),mime('11.epub'))
 })
 assert.equal((await api.active()).size,49)
 assert.deepEqual(Buffer.from(await api.download('11.epub','EPUB')),files.get('11.epub'))
 assert.equal(urls.length,3)
 assert.equal(urls[2],project+'/storage/v1/object/authenticated/btp-books/'+pins.find(p=>p.id==='11.epub').object_key)
 api.close()
 await assert.rejects(api.active())
})
test('missing sessions, unapproved IDs, inactive, inconsistent or duplicate rows fail before download',async t=>{
 let rows=[],calls=0
 const api=privateDelivery(key,async()=>'fixture')
 const {id}=pins[0]
 const open=()=>api.download(id,'EPUB')
 t.mock.method(globalThis,'fetch',async url=>{calls++;return response(url,JSON.stringify(rows),'application/json')})
 await assert.rejects(privateDelivery(key,async()=>undefined).download(id,'EPUB'))
 await assert.rejects(api.download('../'+id,'EPUB'))
 await assert.rejects(api.download(id,'PDF'))
 assert.equal(calls,0)
 const m=mappings[0]
 for(const sample of [[],[m,m],[mappings[1]],[{...m,active:false}],[{...m,object_key:'https://elsewhere.invalid'}],[{...m,sha256:'0'.repeat(64)}],[{...m,byte_count:1}]]) {
   rows=sample
   const before=calls
   await assert.rejects(open())
   assert.equal(calls,before+1)
 }
})
test('reject partial, corrupt, oversized, wrong MIME, redirected or cancelled responses',async t=>{
 const id='11.epub'
 const bytes=files.get(id)
 const corrupt=Buffer.from(bytes)
 corrupt[30]^=1
 let produce
 const api=privateDelivery(key,async()=>'fixture')
 t.mock.method(globalThis,'fetch',async url=>url.includes('/rest/') ? response(url,JSON.stringify(mappings.filter(r=>r.edition_id===id)),'application/json'):produce(url))
 for (produce of [
   u=>response(u,bytes,mime(id),206),u=>response(u,bytes,mime(id),403),
   u=>response(u,bytes.subarray(1),mime(id)),u=>response(u,Buffer.concat([bytes,Buffer.from('x')]),mime(id)),
   u=>response(u,Buffer.alloc(bytes.length),mime(id)),u=>response(u,corrupt,mime(id)),
   u=>response(u,bytes,'application/pdf'),u=>response(u,bytes,'text/html'),
   u=>response(u+'?redirect',bytes,mime(id)),u=>Object.defineProperty(response(u,bytes,mime(id)),'redirected',{value:true}),
   u=>{api.close();return response(u,bytes,mime(id))}
 ]) await assert.rejects(api.download(id,'EPUB'))
})
test('local model of inspected RLS restricts object reads to members, active keys and authenticated GET',async()=>{
 const db = new PGlite()
 try {
  await db.exec(readFileSync('tests/access.test.mjs','utf8').split('await db.exec(`')[1].split('`')[0])
  await db.exec(readFileSync('supabase/schema.sql','utf8'))
  const [a,b,c]=[1,2,3].map(i=>'00000000-0000-4000-8000-00000000000'+i)
  // Isolated PGlite fixture only. Never run this DDL against Supabase.
  await db.exec(`
   insert into auth.users values ('${a}'),('${b}'),('${c}');
   insert into space_members(user_id,seat) values ('${a}',1),('${b}',2);
   create table public.edition_delivery(object_key text primary key,active boolean);
   alter table public.edition_delivery enable row level security;
   grant select on public.edition_delivery to authenticated;
   grant usage on schema storage to anon;
   grant select,insert,update,delete on storage.objects to authenticated,anon;
   create policy member_active_editions on public.edition_delivery for select to authenticated
    using(active and (select btp_private.member()));
   create function storage.allow_any_operation(expected text[]) returns boolean language sql stable as $$
    select coalesce(nullif(regexp_replace(current_setting('test.operation',true),'^storage[.]',''),'')
      = any(array(select regexp_replace(x,'^storage[.]','') from unnest(expected) x)),false)
   $$;
   create policy btp_books_authenticated_download on storage.objects for select to authenticated using(
    bucket_id='btp-books' and storage.allow_any_operation(array['storage.object.get_authenticated','object.get_authenticated_info'])
    and (select btp_private.member()) and exists(select 1 from public.edition_delivery d where d.active and d.object_key=objects.name));
   insert into public.edition_delivery values ('ready',true),('inactive',false);
   insert into storage.objects values ('btp-books','ready'),('btp-books','inactive'),('btp-books','unknown');
  `)
  const names=async()=> (await db.query("select name from storage.objects where bucket_id='btp-books'")).rows.map(r=>r.name)
  for(const user of [a,b,c,null]){
    await db.exec('reset role')
    await db.exec(user ? `set role authenticated; set test.uid='${user}'` : 'set role anon')
    const member=user===a||user===b
    for(const op of ['','object.list','storage.object.sign','storage.object.get_public','storage.object.get_authenticated','object.get_authenticated','object.get_authenticated_info','storage.object.get_authenticated_info']){
      await db.exec(`set test.operation='${op}'`)
      assert.deepEqual(await names(),member && ['object.get_authenticated','object.get_authenticated_info'].includes(op.replace(/^storage[.]/,''))?['ready']:[])
    }
    await assert.rejects(db.exec("insert into storage.objects values('btp-books','new')"))
    await db.exec("update storage.objects set name='changed' where bucket_id='btp-books'; delete from storage.objects where bucket_id='btp-books'")
    await assert.rejects(db.exec('update public.edition_delivery set active=true'))
    await db.exec('reset role')
    assert.deepEqual((await names()).sort(),['inactive','ready','unknown'])
  }
 } finally { await db.close() }
})
