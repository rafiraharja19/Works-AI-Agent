import zipfile, sys, re
for f in sys.argv[1:]:
    z = zipfile.ZipFile(f)
    hits = {}
    for n in z.namelist():
        if n.endswith('.xml'):
            x = z.read(n).decode('utf-8', 'ignore')
            for t in re.findall(r'TEMPELUNDO|REVX|KOMX|FNX|HDRX|CCX|BOXX|COLX', x):
                hits.setdefault(t, {}).setdefault(n, 0); hits[t][n] += 1
    x = z.read('word/document.xml').decode()
    print(f.split('/')[-1], hits, 'ins', x.count('<w:ins '), 'del', x.count('<w:del '), 'comment', x.count('commentRangeStart'), 'sdt', x.count('<w:sdt>'))
