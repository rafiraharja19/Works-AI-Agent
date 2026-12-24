import fitz
for a, b in [('contoh.xlsx','contoh-edit.xlsx'),('kaya.xlsx','kaya-edit.xlsx'),('kaya.xlsx','kaya-calc.xlsx'),('kaya-makro.xlsm','kaya-makro-edit.xlsm'),('ttd.xlsx','ttd-edit.xlsx'),('contoh.xlsx','contoh-makro-dasar-edit.xlsm')]:
    x, y = fitz.open(f'out/xlpdf/{a}.pdf'), fitz.open(f'out/xlpdf/{b}.pdf')
    d = [i+1 for i in range(min(len(x), len(y))) if x[i].get_pixmap(dpi=50).samples != y[i].get_pixmap(dpi=50).samples]
    print(f'{a} -> {b}: pages {len(x)} -> {len(y)}; differ {d}')
