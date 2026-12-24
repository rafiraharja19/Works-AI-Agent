# Banding PDF ekspor Word: jumlah halaman dan piksel tiap halaman (50 dpi).
import fitz, os
for f, ext in [(n, 'docx') for n in ('contoh', 'kaya', 'besar', 'raksasa')] + [('makro', 'docm')]:
    a = fitz.open(f'out/wordpdf/{f}.{ext}.pdf')
    for kind in ('resave', 'edit'):
        b = fitz.open(f'out/wordpdf/{f}-{kind}.{ext}.pdf')
        diff = [i + 1 for i in range(min(len(a), len(b))) if a[i].get_pixmap(dpi=50).samples != b[i].get_pixmap(dpi=50).samples]
        print(f'{f} {kind}: pages {len(a)} -> {len(b)}; pages with pixel diff: {len(diff)} {diff[:6]}')
