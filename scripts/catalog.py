"""Refresh the public discovery cache from provider metadata only. Run from repo root."""
import argparse, gzip, json, re, tarfile, urllib.request, xml.etree.ElementTree as ET
from pathlib import Path
from collections import defaultdict, Counter
from html import unescape
from tempfile import TemporaryDirectory
from shutil import copyfileobj

PG='https://www.gutenberg.org/cache/epub/feeds/rdf-files.tar.bz2'
SE='https://standardebooks.org/feeds/atom/new-releases'
dest=Path('public/catalog')
def serialize(x):
    return json.dumps(x,ensure_ascii=False,separators=(',',':')).encode()
def pack(name,x):
    (dest/name).write_bytes(gzip.compress(serialize(x),compresslevel=6,mtime=0))
def pgdata(path):
    rows=[]; summaries=defaultdict(dict); stats=Counter()
    with tarfile.open(path,'r|bz2') as tar:
        for f in tar:
            if not f.isfile() or not re.search(r'/pg\d+.rdf$',f.name) or f.size>2_000_000: continue
            xml=tar.extractfile(f).read().decode()
            def values(tag,body=xml):
                return [unescape(' '.join(v.split())) for v in re.findall('<'+tag+r'(?: [^>]*)?>([^<]*)</'+tag+'>',body)]
            def parts(tag):
                return [v for block in re.findall('<'+tag+'>(.*?)</'+tag+'>',xml,re.S) for v in values('rdf:value',block)]
            if values('dcterms:rights')!=['Public domain in the USA.'] or 'Text' not in parts('dcterms:type'):continue
            formats=[kind for kind,mt in [('EPUB','application/epub+zip'),('PDF','application/pdf'),('HTML','text/html'),('Text','text/plain')] if '>'+mt in xml]
            title=values('dcterms:title')
            if not formats or not title:continue
            id=int(re.search(r'pg(\d+).rdf',f.name)[1])
            names=[]
            for block in re.findall('<dcterms:creator>(.*?)</dcterms:creator>',xml,re.S):
                for name in values('pgterms:name',block):
                    name=re.sub(r' \([^)]*\)','',name)
                    names.append(' '.join(reversed(name.split(', ',1))))
            subjects=[s for s in parts('dcterms:subject') if len(s)>3]+[s.removeprefix('Category: ') for s in parts('pgterms:bookshelf') if s.startswith('Category: ')]
            lang=parts('dcterms:language')
            summary=values('pgterms:marc520')
            if summary:summaries[id//1000][id]=summary[0]
            rows.append([id,title[0],', '.join(names) or 'Unknown',','.join(lang),'; '.join(dict.fromkeys(subjects)),','.join(formats),int((values('pgterms:downloads') or ['0'])[0]),(values('dcterms:issued') or [''])[0]])
            stats.update(lang)
            if len(rows)%20000==0:print('Read',len(rows),flush=True)
    assert len(rows)>50000 and len(set(r[0] for r in rows))==len(rows)
    rows.sort(key=lambda r:-r[6])
    print(len(rows),len(serialize(rows)),sum(map(len,summaries.values())),stats.most_common(10))
    pack('gutenberg.bin',rows)
    for n,chunk in summaries.items():pack(f'summary-{n}.bin',chunk)
    (dest/'counts.json').write_bytes(serialize(dict(count=len(rows),languages=dict(stats),summaries=sum(map(len,summaries.values())))))
def standard(path):
    feed=ET.parse(path);ns='{http://www.w3.org/2005/Atom}'
    rows={}
    for item in feed.findall(ns+'entry'):
        def text(tag):return item.findtext(ns+tag,'')
        url=text('id')
        if not re.fullmatch(r'https://standardebooks.org/ebooks/[a-z0-9/-]+',url):continue
        if not any(link.get('type')=='application/epub+zip' and link.get('href','').startswith(url+'/downloads/') for link in item.findall(ns+'link')):continue
        rows[url]=dict(title=text('title'),author=', '.join(a.findtext(ns+'name','') for a in item.findall(ns+'author')),url=url,description=text('summary'),genre='; '.join(t.get('term','') for t in item.findall(ns+'category')),issued=text('published')[:10],rights=text('rights'))
    assert rows
    print('Standard Ebooks',len(rows))
    Path('src/catalog/releases.json').write_bytes(serialize(list(rows.values())))

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--rdf');p.add_argument('--atom');p.add_argument('--only',choices=['pg','se'])
    args=p.parse_args()
    dest.mkdir(parents=True,exist_ok=True)
    with TemporaryDirectory() as tmp:
        for key,url,local,run in [('se',SE,args.atom,standard),('pg',PG,args.rdf,pgdata)]:
            if args.only and args.only!=key:continue
            if not local:
                local=Path(tmp)/key
                with urllib.request.urlopen(url,timeout=240) as data,open(local,'wb') as stream:copyfileobj(data,stream)
            run(local)
