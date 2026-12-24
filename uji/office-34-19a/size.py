import os, io, json, gzip, zipfile
def walk(d): return [os.path.join(r, f) for r, _, fs in os.walk(d) for f in fs]
def total(files):
    raw = sum(os.path.getsize(f) for f in files)
    z = io.BytesIO()
    with zipfile.ZipFile(z, "w", zipfile.ZIP_LZMA) as out:
        for f in files: out.write(f, os.path.basename(f))
    return raw, len(z.getvalue())
fs = walk("out/size-silurus")
print("silurus-only dist: files=%d raw=%d lzma=%d" % ((len(fs),) + total(fs)))
for f in sorted(fs, key=os.path.getsize, reverse=True)[:25]: print(os.path.getsize(f), os.path.basename(f))
on_disk = {os.path.basename(f): os.path.getsize(f) for f in walk("out/dist")}
seen = {}
for n in ("silurus-view.jsonl",):
    for l in open("out/" + n, encoding="utf-8"):
        r = json.loads(l)
        if r["id"] in ("v-docx-p0", "v-xlsx-data", "v-pptx-a", "v-csv-nodelim", "w-docx", "w-xlsx", "w-pptx"):
            names = [os.path.basename(x[0]) for x in r.get("resources", []) if x[0].startswith("assets/")]
            got = [(x, on_disk.get(x, 0)) for x in dict.fromkeys(names)]
            print(r["id"], "loaded bytes=", sum(s for _, s in got), [f"{n[:34]}:{s}" for n, s in got])
