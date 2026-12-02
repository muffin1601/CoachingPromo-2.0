import csv,json,collections,sys
sys.stdout.reconfigure(encoding='utf-8')
L=json.load(open('crawl_live.json',encoding='utf-8')); F=json.load(open('crawl_fixed.json',encoding='utf-8'))
gsc=list(csv.DictReader(open('gsc_urls.csv',encoding='utf-8')))
def cls(r):
    h=r['hops']; last=h[-1]; ni='noindex' in str(last.get('robots'))+str(last.get('xRobots'))
    pre=f"{len(h)-1}hop->" if len(h)>1 else ''
    if last['status']!=200: return f"{pre}{last['status']}"
    if ni: return pre+'200 noindex'
    if last.get('canonical') and last['canonical']!=last['url']: return pre+'200 canonical-elsewhere'
    return pre+'200 indexable'
c=collections.Counter()
for g in gsc: c[(g['issue'][:24], cls(L['results'][g['url']]), cls(F['results'][g['url']]))]+=1
print('COUNT | ISSUE | LIVE (before) | FIXED BUILD (after)')
for k,v in sorted(c.items()): print(v,'|',' | '.join(k))
print('sitemap live',len(L['sitemap']),'fixed',len(F['sitemap']), 'diff', set(F['sitemap'])^set(L['sitemap']))
print('fixed sitemap classes',collections.Counter(cls(F['results'][u]) for u in F['sitemap']))
