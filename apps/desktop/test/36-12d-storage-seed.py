"""Data BUATAN untuk uji interaksi 36.12d (Settings › Storage). Hanya menulis di bawah akar ujinya sendiri.

    python -I 36-12d-storage-seed.py db <cache> <catatan> <mb>      # sebelum aplikasi menyala: percakapan, repo, salinan tugas
    python -I 36-12d-storage-seed.py files <cache> <catatan> <mb>   # sesudah menyala, agar penyapu awal tidak membuangnya lebih dulu

WORKS_DATA_DIR = <akar>/data dan TEMP = <akar>/tmp wajib sudah diisi.
"""
import os
import subprocess
import sys
import time
from pathlib import Path

DATA = Path(os.environ["WORKS_DATA_DIR"])
ROOT = DATA.parent
TEMP = Path(os.environ["TEMP"])
if not ROOT.name.startswith("e2e-") or ROOT.parent.name != "halaman-storage" or TEMP != ROOT / "tmp":
    raise SystemExit("WORKS_DATA_DIR/TEMP harus folder uji buatan")
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "services" / "agent"))

OLD = time.time() - 3 * 86400
MB = 1024 * 1024


def put(path: Path, size: int = 2048) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b"w" * size)
    os.utime(path, (OLD, OLD))
    return path


def git(path: Path, *args: str) -> None:
    subprocess.run(["git", "-C", str(path), "-c", "user.name=Seed", "-c", "user.email=seed@example.invalid", *args], check=True, capture_output=True)


def seed_db() -> None:
    import worktrees
    from store import agent_runs, audit, db

    db.execute("INSERT INTO conversations (id, title) VALUES ('garden', 'Garden plan')")
    repo = ROOT / "shop-site"
    put(repo / "assets" / "hero.bin", 3 * MB)
    put(repo / "README.md")
    git(repo, "init", "-q", "-b", "main")
    git(repo, "add", ".")
    git(repo, "commit", "-q", "-m", "start")
    audit.add_folder(str(repo), "readwrite")
    copies = {}
    for title in ("Tidy the README", "Add checkout page", "Try new colors"):
        created = worktrees.create(str(repo))
        row = agent_runs.create("claude", str(repo), created, title)
        agent_runs.finish(row["id"], "completed")
        copies[title] = Path(created["path"])
    conn = db.connection()
    conn.execute("CREATE TABLE seed_junk (b BLOB)")
    conn.executemany("INSERT INTO seed_junk VALUES (randomblob(?))", [(MB,)] * int(sys.argv[4]))
    conn.execute("DROP TABLE seed_junk")  # halaman kosong untuk bagian `compact`
    conn.commit()
    checkout = copies["Add checkout page"]
    put(checkout / "checkout.html", MB)
    git(checkout, "add", "checkout.html")
    git(checkout, "commit", "-q", "-m", "checkout")
    (copies["Try new colors"] / "README.md").write_text("new colors\n", encoding="utf-8")


def seed_files() -> None:
    profile = DATA / "browser-profile"
    for number in range(int(sys.argv[2])):  # banyak berkas kecil: pembersihan cukup lama untuk dilihat
        put(profile / "Default" / "Code Cache" / f"{number // 500}" / f"c{number}", 512)
    for number in range(40):
        put(profile / "Default" / "Cache" / f"f{number}", 256 * 1024)
    put(profile / "ShaderCache" / "shader.bin", 4 * MB)
    put(profile / "Default" / "GPUCache" / "data_0", 2 * MB)
    put(profile / "Default" / "Cookies", 300 * 1024)
    put(DATA / "skills" / "notes.md")
    backups = DATA / "backups"
    for name in ("works-20260105-090000.db", "works-20261101-090000-pre-migrate-v80.db", "works-20261220-090000.db"):
        put(backups / name, 2 * MB)
    for number in range(int(sys.argv[3])):  # ribuan butir untuk mengukur kelancaran
        put(backups / f"note-{number:04}.txt", 64)
    files = DATA / "files"
    put(files / "checkpoints" / "run1" / "before.txt", MB)
    put(files / "chat-uploads" / "photo.jpg", MB)
    for name, size in (("robot-walk.mp4", 6 * MB), ("garden.png", 2 * MB), ("sunset.png", MB)):
        put(files / "ai-generated" / "garden" / name, size)
    for name in ("works-run-a1", "works-run-b2", "works-export-c3", "works-misc"):
        put(TEMP / name / "out.bin", 3 * MB)
        os.utime(TEMP / name, (OLD, OLD))


{"db": seed_db, "files": seed_files}[sys.argv[1]]()
