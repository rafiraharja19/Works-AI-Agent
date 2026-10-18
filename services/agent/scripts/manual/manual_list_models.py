import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from google import genai

from config import GEMINI_API_KEY


client = genai.Client(api_key=GEMINI_API_KEY)

print("\n🔍 MENCARI MODEL YANG TERSEDIA UNTUK AKUN INI...\n")
print("-" * 40)

try:
    for m in client.models.list():
        actions = getattr(m, "supported_actions", None) or []
        if "generateContent" in actions:
            print(f"✅ Ditemukan: {m.name}")
    print("-" * 40)
    print("\nPencarian selesai!")
except Exception as e:
    print(f"❌ ERROR: {e}")
