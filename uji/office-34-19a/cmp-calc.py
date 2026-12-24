import json, sys, zipfile, re
exec(open('cmp-xlsx.py', encoding='utf-8').read().split('import zlib')[0])
ref = json.load(open('out/excel-calc.json', encoding='utf-8-sig'))
got = cells(zipfile.ZipFile(sys.argv[1])); old = cells(zipfile.ZipFile('samples/kaya.xlsx'))
for a, (formula, want) in ref.items():
    g = got.get(('sheet2', a), (None, None, None))[1]; o = old.get(('sheet2', a), (None, None, None))[1]
    w = f'{float(want):.10g}' if isinstance(want, (int, float)) else want
    ok = 'sama' if g == w else ('LAMA' if g == o else 'BEDA')
    print(f'{ok:4} {a:4} {str(formula)[:48]:48} excel={w!s:28} pustaka={g!s:28} awal={o}')
