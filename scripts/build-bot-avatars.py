"""Bangun avatar templat bergerak (35.6h) dari sumber WebP animasi 512 px.

Pakai: python -I scripts/build-bot-avatars.py <folder sumber berisi input_file_N.webp>
Keluaran: apps/ui/src/assets/bot-avatars/ (kecil, besar, diam, manifest.json).
"""

import json
import sys
from pathlib import Path

from PIL import Image, ImageSequence

OUT = Path(__file__).resolve().parents[1] / "apps" / "ui" / "src" / "assets" / "bot-avatars"
SMALL, LARGE = 80, 128  # 2x dari ukuran tampil: daftar/rail <= 40 px, pemilih/layar Bot <= 64 px

# nomor sumber, nama, tag peran (dipakai draf Team), id templat lama yang dipetakan ke sini
AVATARS = [
    (0, "Truffle", "chef food", ""),
    (1, "Luna", "coach wellness", ""),
    (2, "Zest", "sales growth", ""),
    (3, "Hex", "coder developer", "02-blue"),
    (4, "Biscuit", "marketer social", "10-cat"),
    (5, "Acorn", "archivist librarian", ""),
    (6, "Wisp", "designer", "07-jelly"),
    (7, "Gourd", "finance budget", ""),
    (8, "Pebble", "assistant general", "01-mochi"),
    (9, "Shell", "support helpdesk", ""),
    (13, "Shroom", "storyteller content", "13-shroom"),
    (14, "Cactus", "security guard", "15-cactus"),
    (15, "Penguin", "operations devops", "16-penguin"),
    (16, "Fox", "strategist", "17-fox"),
    (17, "Owl", "teacher tutor", "19-owl"),
    (18, "Robo", "automation engineer", "21-robo"),
    (19, "Ember", "tester qa", "22-ember"),
    (20, "Planet", "explorer web", "23-planet"),
    (21, "Berry", "community", "28-berry"),
    (22, "Bee", "data builder", "29-bee"),
    (23, "Bear", "reviewer auditor", "05-bear 25-panda"),
    (24, "Chick", "junior intern", "26-chick"),
    (25, "Whale", "database infrastructure", "27-whale"),
    (26, "Turtle", "documentation", "30-turtle"),
    (27, "Sun", "morning briefing", "24-sun"),
    (28, "Frog", "debugger", "18-frog"),
    (29, "Octo", "coordinator manager", "20-octo"),
    (30, "Ghost", "privacy", "14-ghost"),
    (31, "Star", "assistant general", "11-star"),
    (32, "Moon", "scheduler night", "12-moon"),
    (33, "Cloud", "planner", "03-cloud"),
    (34, "Toadstool", "game fun", ""),
    (35, "Heart", "writer narrator", "04-bunny"),
    (36, "Drop", "editor video", "09-drop"),
    (37, "Leaf", "analyst", "08-sprout"),
    (38, "Prickle", "legal compliance", ""),
    (39, "Mug", "meeting secretary", ""),
    (40, "Flower", "researcher", "06-clover"),
    (41, "Cupcake", "events", ""),
    (42, "Waddle", "translator", ""),
]


def square_box(frames):
    """Potong persegi yang memuat semua bingkai, agar gambar memenuhi ubin tanpa memotong gerak."""
    boxes = [frame.getchannel("A").getbbox() for frame in frames]
    left, top = min(b[0] for b in boxes), min(b[1] for b in boxes)
    right, bottom = max(b[2] for b in boxes), max(b[3] for b in boxes)
    half = (max(right - left, bottom - top) * 1.02) / 2
    cx, cy = (left + right) / 2, (top + bottom) / 2
    return (round(cx - half), round(cy - half), round(cx + half), round(cy + half))


def dominant(frame):
    pixels = [p[:3] for p in frame.resize((64, 64)).getdata() if p[3] > 240]
    colors = Image.new("RGB", (len(pixels), 1))
    colors.putdata(pixels)
    return "#%02x%02x%02x" % max(colors.quantize(8).convert("RGB").getcolors(64))[1]


def main(source: Path) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.webp"):
        old.unlink()
    manifest = []
    for number, name, tags, legacy in AVATARS:
        with Image.open(source / f"input_file_{number}.webp") as image:
            frames = [frame.convert("RGBA") for frame in ImageSequence.Iterator(image)]
        box = square_box(frames)
        frames = [frame.crop(box) for frame in frames[::2]]  # 24 bingkai @100 ms: anggaran ukuran
        stem = f"bot-avatar-{number:02d}-{name.lower()}"
        entry = {"id": stem, "small": f"{stem}-{SMALL}.webp", "large": f"{stem}-{LARGE}.webp", "still": f"{stem}-still.webp"}
        for key, side in (("small", SMALL), ("large", LARGE)):
            resized = [frame.resize((side, side), Image.LANCZOS) for frame in frames]
            resized[0].save(
                OUT / entry[key], save_all=True, append_images=resized[1:], duration=100, loop=0, quality=80, alpha_quality=80, method=4
            )
        frames[0].resize((LARGE, LARGE), Image.LANCZOS).save(OUT / entry["still"], quality=85, method=6)
        entry.update(
            label={"id": name, "en": name},
            tags=tags.split(),
            legacy=[f"bot-avatar-{old}" for old in legacy.split()],
            color=dominant(frames[0]),
        )
        manifest.append(entry)
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8", newline="\n")
    total = sum(path.stat().st_size for path in OUT.iterdir())
    print(f"{len(manifest)} avatars, {total / 1024 / 1024:.2f} MB")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
