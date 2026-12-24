import zipfile, sys, re, xml.etree.ElementTree as ET
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
for f in sys.argv[1:]:
    z = zipfile.ZipFile(f)
    root = ET.fromstring(z.read('word/document.xml'))
    ps = root.iter(W + 'p')
    out = []
    for p in list(ps)[:14]:
        runs = []
        for r in p.iter(W + 'r'):
            t = ''.join(x.text or '' for x in r if x.tag in (W + 't', W + 'delText'))
            b = r.find(f'{W}rPr/{W}b') is not None
            if t: runs.append(f'<b>{t}</b>' if b else t)
        num = p.find(f'{W}pPr/{W}numPr') is not None
        out.append(('* ' if num else '') + ''.join(runs)[:90])
    x = z.read('word/document.xml')
    print('==', f.split('/')[-1], 'tbl', x.count(b'<w:tbl>'), 'drawing', x.count(b'<w:drawing>'), 'media', sum(n.startswith('word/media/') for n in z.namelist()), 'jahat', sum(b'jahat' in z.read(n) or b'javascript:' in z.read(n) for n in z.namelist()))
    print('  ' + ' | '.join(out))
