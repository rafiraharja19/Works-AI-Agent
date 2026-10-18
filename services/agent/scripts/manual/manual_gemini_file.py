import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from pathlib import Path

from google import genai

from config import GEMINI_API_KEY
from gemini_client import generate


client = genai.Client(
    api_key=GEMINI_API_KEY
)


# ============================================================
# File location
# ============================================================

BASE_DIR = Path(__file__).resolve().parent

FILE_PATH = BASE_DIR / "Artikel.pdf"


if not FILE_PATH.exists():
    raise FileNotFoundError(
        f"File tidak ditemukan:\n{FILE_PATH}"
    )


print(
    f"Uploading file:\n{FILE_PATH}"
)


# ============================================================
# Upload
# ============================================================

file_ref = client.files.upload(
    file=str(FILE_PATH)
)


print(
    f"File uploaded successfully:\n"
    f"{file_ref.name}"
)


# ============================================================
# Generate
# ============================================================

response = generate(
    contents=[{"role": "user", "text": """
Analisis file yang diberikan.

Jelaskan:

1. Judul penelitian
2. Metodologi penelitian
3. Metode pengumpulan data
4. Kesimpulan utama
"""}],
    model="gemini-3.5-flash",
    file_ref=file_ref,
)


print("\n" + "=" * 70)
print("GEMINI FILE TEST")
print("=" * 70)

print(response)
