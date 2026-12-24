import sys
exec(open('cmp-xlsx.py', encoding='utf-8').read().split('import zlib')[0])
for p in sys.argv[1:]:
    z = zipfile.ZipFile('out/saved/' + p); c = cells(z)
    keys = {'op-types': lambda k: k[1][0]=='A', 'op-paste': lambda k: k[1] in ('A5','B5','A6','B6'), 'ui': lambda k: k[0]=='sheet1'}
    f = next((v for n, v in keys.items() if p.startswith(n)), None)
    if f: print(p, len(z.namelist()), {k[1]: v for k, v in c.items() if f(k)})
    else: print(p, len(z.namelist()))
