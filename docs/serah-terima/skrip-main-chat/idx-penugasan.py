import re
p = r"D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-14b-works-lanjutan-15334e\docs\status\penugasan\README.md"
s = open(p, encoding="utf-8").read()
rows = [
    ("p11-2n-sources-kosong", "14b 11.2n Teks kosong kartu Sources saat pencarian web tidak tersedia", "medium"),
    ("p11-2q-tombol-settings", "14b 11.2q Semua tombol Settings ukuran kecil", "medium"),
    ("p11-2r-tombol-jendela-redup", "14b 11.2r Tombol jendela ikut redup", "high"),
]
m = re.search(r"## Penugasan \((\d+)\)", s)
n = int(m.group(1)) + len(rows)
s = s.replace(m.group(0), f"## Penugasan ({n})")
L = s.split("\n")
i = next(i for i, l in enumerate(L) if "[p11-2s-toggle-sidebar](" in l)
for k, (slug, judul, eff) in enumerate(rows):
    L.insert(i + 1 + k, f"| 2026-11-14 | [{slug}]({slug}.md) | {judul} | claude-sonnet-5-5 | {eff} | — | — |")
open(p, "w", encoding="utf-8", newline="\n").write("\n".join(L))
print(n)
