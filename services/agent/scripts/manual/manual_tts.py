import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import tempfile

import asyncio
import edge_tts
import os

async def test_tts():
    text = "Halo, ini suara dari chatbot TasKU Buddy. Apakah suara ini jelas?"
    communicate = edge_tts.Communicate(text, "id-ID-astropheNeural")
    output_path: Path = Path(tempfile.mkdtemp(prefix="tasku-manual-tts-")) / "test_output.mp3"
    await communicate.save(str(output_path))
    print(f"Suara disimpan di {output_path}")

asyncio.run(test_tts())