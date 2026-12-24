# Inventaris fitur per buku kerja; cetak hanya yang hilang atau berubah.
import zipfile, sys, re, collections, xml.etree.ElementTree as ET

def inv(path):
    z = zipfile.ZipFile(path); c = collections.Counter(); names = z.namelist()
    for n in names:
        kind = re.sub(r'\d+(?=\.\w+(\.rels)?$)', '', n)
        c['part ' + kind] += 1
        if n.endswith(('.bin', '.png', '.sigs')):
            c['bytes ' + n] = zlib.crc32(z.read(n))
        if not n.endswith(('.xml', '.vml', '.rels')) or n.endswith('.vml'):
            continue
        root = ET.fromstring(z.read(n))
        area = kind.split('/')[-1]
        for e in root.iter():
            t = e.tag.split('}')[-1]; a = {k.split('}')[-1]: v for k, v in e.attrib.items()}
            c[f'{area}:{t}'] += 1
            if t == 'cfRule': c['cfRule type ' + a.get('type', '')] += 1
            if t == 'pane': c[f'pane {n[-10:]} {a.get("state")} x={a.get("xSplit")} y={a.get("ySplit")}'] += 1
            if t == 'row' and a.get('hidden') == '1': c['hidden row'] += 1
            if t == 'col' and a.get('hidden') == '1': c['hidden col'] += 1
            if a.get('outlineLevel', '0') != '0': c['outlineLevel'] += 1
            if t == 'sheet' and a.get('state'): c['sheet state ' + a['state']] += 1
            if t == 'sheetProtection': c['protect attrs ' + ' '.join(sorted(a))] += 1
            if t == 'c' and 'cm' in a: c['dynamic-array cell'] += 1
            if t == 'f' and a.get('t'): c['f t=' + a['t']] += 1
            if t == 'definedName': c[f'name {a.get("name")}={e.text}'] += 1
            if t == 'numFmt' and 'formatCode' in a: c['numFmt ' + a['formatCode']] += 1
    return z, set(names), c

def cells(z):
    sh = []
    if 'xl/sharedStrings.xml' in z.namelist():
        sh = [''.join(t.text or '' for t in si.iter() if t.tag.endswith('}t')) for si in ET.fromstring(z.read('xl/sharedStrings.xml'))]
    xfs, fm = [], {}
    st = ET.fromstring(z.read('xl/styles.xml'))
    for e in st.iter():
        if e.tag.endswith('}numFmt') and e.get('numFmtId'): fm[e.get('numFmtId')] = e.get('formatCode')
        if e.tag.endswith('}cellXfs'): xfs = [fm.get(x.get('numFmtId', '0'), x.get('numFmtId', '0')) for x in e]
    out = {}
    for n in sorted(z.namelist()):
        if not re.match(r'xl/worksheets/[^/]+\.xml$', n): continue
        for x in ET.fromstring(z.read(n)).iter():
            if not x.tag.endswith('}c'): continue
            f = v = None
            for k in x:
                tag = k.tag.split('}')[-1]
                if tag == 'f': f = k.text
                if tag == 'v': v = k.text
                if tag == 'is': v = ''.join(t.text or '' for t in k.iter() if t.tag.endswith('}t'))
            if x.get('t') == 's' and v is not None: v = sh[int(v)]
            if x.get('t') in (None, 'n') and v is not None: v = f'{float(v):.10g}'
            if f is None and v is None: continue
            out[(n[14:-4], x.get('r'))] = (f, v, xfs[int(x.get('s', 0))])
    return out

import zlib
a, names_a, ca = inv(sys.argv[1])
for p in sys.argv[2:]:
    b, names_b, cb = inv(p)
    print(f'== {sys.argv[1]} -> {p}: parts {len(names_a)} -> {len(names_b)}')
    print('  lost parts:', sorted(names_a - names_b)); print('  added:', sorted(names_b - names_a))
    for k in sorted(set(ca) | set(cb)):
        if ca[k] != cb[k] and not k.startswith('part '): print(f'    {k}: {ca[k]} -> {cb[k]}')
    x, y = cells(a), cells(b)
    d = [(k, x.get(k), y.get(k)) for k in sorted(set(x) | set(y)) if x.get(k) != y.get(k)]
    print(f'  cells differ (formula, value, numFmt): {len(d)} of {len(x)}')
    for r in d[:40]: print('     ', r[0][0], r[0][1], r[1], '->', r[2])
