import sys
from PIL import Image, ImageDraw, ImageFont
out, cols, cw = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
items = [a.split("=", 1) for a in sys.argv[4:]]
font = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 20)
tiles = []
for label, path in items:
    im = Image.open(path).convert("RGB")
    im = im.resize((cw, round(im.height * cw / im.width)), Image.LANCZOS)
    t = Image.new("RGB", (cw, im.height + 34), "#111827")
    t.paste(im, (0, 34))
    ImageDraw.Draw(t).text((8, 4), label, fill="white", font=font)
    tiles.append(t)
rows = [tiles[i:i + cols] for i in range(0, len(tiles), cols)]
H = sum(max(t.height for t in r) + 10 for r in rows)
sheet = Image.new("RGB", (cols * (cw + 10), H), "#9ca3af")
y = 0
for r in rows:
    for i, t in enumerate(r):
        sheet.paste(t, (i * (cw + 10), y))
    y += max(t.height for t in r) + 10
sheet.save(out)
