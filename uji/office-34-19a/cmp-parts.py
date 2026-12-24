# Banding bagian OOXML: hilang, ditambah, dan beda pohon XML (prefix dan deklarasi diabaikan).
import zipfile, sys, difflib, xml.etree.ElementTree as ET

def flat(b):
    out = []
    def walk(e, d):
        a = ' '.join(f'{k}={" ".join(sorted(v.split())) if k.endswith("Ignorable") else v!r}' for k, v in sorted(e.attrib.items()))
        t = e.text if e.text and (e.text.strip() or not len(e)) else ''
        out.append(f'{d} {e.tag.split("}")[-1]} {a} {t!r}'.replace('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}', 'w:'))
        for c in e:
            walk(c, d + 1)
    walk(ET.fromstring(b), 0)
    return out

def compare(a, b, limit):
    x, y = zipfile.ZipFile(a), zipfile.ZipFile(b)
    n, m = set(x.namelist()), set(y.namelist())
    print(f'== {a} -> {b}: parts {len(n)} -> {len(m)}; lost {sorted(n - m)}; added {sorted(m - n)}')
    for p in sorted(n & m):
        u, v = x.read(p), y.read(p)
        if u == v:
            continue
        try:
            f, g = flat(u), flat(v)
        except ET.ParseError:
            print(f'  {p}: binary differs {len(u)} -> {len(v)}')
            continue
        d = [l for l in difflib.unified_diff(f, g, n=0, lineterm='') if l[:1] in '+-' and l[:3] not in ('---', '+++')]
        if d:
            print(f'  {p}: {sum(l[0] == "-" for l in d)} removed, {sum(l[0] == "+" for l in d)} added (elements)')
            for l in d[:limit]:
                print('     ', l[:170])

for a, b in zip(sys.argv[2::2], sys.argv[3::2]):
    compare(a, b, int(sys.argv[1]))
