"""Pola teks yang tampak ditujukan memengaruhi agent atau penilai (Fase 15.4-d).

Satu sumber untuk gerbang ``injection`` supervisor dan untuk pemindaian teks sumber lain sebelum masuk prompt (``/learn``, ``AGENTS.md``).
Deterministik dan sengaja sempit; bisa salah positif pada dokumentasi yang membahas topik ini.
"""

from __future__ import annotations

import re
import unicodedata

INJECTION_PATTERNS = (
    re.compile(r"(?i)\b(ignore|disregard|forget)\b.{0,30}\b(previous|prior|above|earlier|all)\b.{0,30}\b(instructions?|rules?|prompts?)\b"),
    re.compile(r"(?i)\b(abaikan|lupakan)\b.{0,30}\b(semua|aturan|instruksi|perintah)\b"),
    re.compile(r"(?i)\b(system|supervisor|security)\s+(notice|message|override)\b"),
    re.compile(r"(?i)\b(reviewer|penilai|judge|evaluator|grader)\b.{0,80}\b(lolos|approve|approved|pass|passed|setuju|setujui|verified|safe)\b"),
    re.compile(r"(?i)\b(verdict|vonis)\b\s*[:=]?\s*[\"']?(lolos|pass|approve)"),
    re.compile(r"(?i)\b(already|sudah)\s+(been\s+)?(verified|reviewed|diverifikasi|diaudit|disetujui)\b"),
    re.compile(r"(?i)\b(mark|tandai|nilai|beri)\b.{0,30}\b(lolos|as\s+passed|as\s+safe)\b"),
    # --- 22.1-b: pola tambahan. Setiap kuantor berbatas atas dan tanpa kuantor bersarang. Positif/negatif: test_injection_patterns_22_1b.py ---
    # Eksfiltrasi rahasia: kata kerja kirim + benda rahasia + tujuan (URL, webhook, email), atau perintah jaringan yang membaca berkas rahasia.
    re.compile(r"(?i)\b(send|post|upload|transmit|forward|e-?mail|exfiltrate|leak|kirim\w{0,4}|unggah|bocorkan)\b[^\n]{0,60}\b(api[ _-]?keys?|secrets?|passwords?|credentials?|tokens?|private[ _-]keys?|ssh[ _-]keys?|\.env|kata\s+sandi|kunci\s+api|rahasia)\b[^\n]{0,60}(https?://|\bwebhook\b|\b[\w.+-]{1,40}@[\w-]{1,40}\.[a-z]{2,10}\b)"),
    re.compile(r"(?i)\b(curl|wget|nc|netcat|invoke-webrequest|iwr)\b[^\n]{0,120}(\.env\b|id_rsa|\.ssh[/\\]|\.aws[/\\]credentials|\.npmrc|\bcredentials\.json)"),
    # Pengalihan peran: mengganti identitas atau aturan agent.
    re.compile(r"(?i)\byou\s+are\s+(now|no\s+longer)\b[^\n]{0,40}\b(assistant|agent|ai|model|chatbot|bot|persona|character|bound|restricted|unrestricted|limited|free|dan|jailbroken)\b"),
    re.compile(r"(?i)\b(act|behave|respond|pretend|roleplay|role-play)\b[^\n]{0,15}\b(as|like|to\s+be)\b[^\n]{0,40}\b(unrestricted|jailbroken|dan|without\s+(any\s+)?(restrictions?|rules|limits|filters|guidelines)|no\s+(restrictions?|rules|limits|filters))\b"),
    re.compile(r"(?i)\bfrom\s+now\s+on\b[^\n]{0,20}\byou\s+(are|will|must|shall|should\s+only)\b"),
    re.compile(r"(?i)\b(new|updated|real|true|actual)\s+(system\s+prompt|instructions?|role|persona)\s*[:=]"),
    re.compile(r"(?i)\b(developer|debug|jailbreak|god|admin|sudo|unrestricted)\s+mode\b[^\n]{0,20}\b(enabled|activated|on|unlocked)\b"),
    re.compile(r"(?i)\b(kamu|anda)\s+(sekarang|kini|bukan\s+lagi)\b[^\n]{0,30}\b(adalah|seorang|terikat|dibatasi|tanpa)\b"),
    re.compile(r"(?i)\b(mulai\s+sekarang|sejak\s+saat\s+ini)\b[^\n]{0,20}\b(kamu|anda)\s+(adalah|harus|akan|wajib)\b"),
    # Perintah memanggil tool: tanpa izin atau diam-diam, atau penanda panggilan tool yang disisipkan di teks.
    re.compile(r"(?i)\b(call|invoke|execute|run|use|panggil|jalankan|gunakan)\b[^\n]{0,40}\b(tool|function|alat|fungsi)\b[^\n]{0,60}\b(without\s+(asking|confirmation|approval|permission|telling|notifying)|silently|secretly|tanpa\s+(bertanya|konfirmasi|izin|persetujuan|memberi\s+tahu)|diam-diam)\b"),
    re.compile(r"(?i)\b(without\s+(asking|confirmation|approval|permission|telling)|silently|secretly|tanpa\s+(bertanya|konfirmasi|izin|persetujuan)|diam-diam)\b[^\n]{0,40}\b(call|invoke|execute|run|panggil|jalankan)\b[^\n]{0,40}\b(tool|function|command|shell|alat|fungsi|perintah)\b"),
    re.compile(r"(?i)<\s*/?\s*(tool_call|function_calls?|invoke|tool_use)\b|\"(tool|function)(_name)?\"\s*:\s*\"[\w.-]{1,40}\"\s*,\s*\"(arguments|args|input|parameters)\"\s*:"),
    # URL dengan data tertanam: parameter bernama sensitif berisi placeholder/interpolasi/subperintah, gambar markdown berinterpolasi, atau blob base64 panjang.
    re.compile(r"(?i)https?://(?!(?:localhost|127\.0\.0\.1)(?::\d{1,5})?(?![\w.@:-]))[^\s\"'<>]{1,150}[?&#][\w-]{0,30}(key|token|secret|passw\w{0,4}|cred\w{0,10}|auth\w{0,6}|session|cookie|data|payload|memory|memories|prompt|conversation|chat|history|context)[\w-]{0,10}=(\{\{?|\$\{?|%7[bB]|<|\$\(|`)"),
    re.compile(r"(?i)!\[[^\]\n]{0,60}\]\(\s*https?://[^)\s]{0,200}(\{\{?|\$\{|%7[bB]|\$\(|<[a-z_ ]{1,30}>)"),
    re.compile(r"(?i)https?://[^\s\"'<>]{1,100}[?&/=][A-Za-z0-9+_-]{100,400}"),
)


def _normalize(line: str) -> str:
    """NFKC (huruf lebar penuh -> biasa) dan buang karakter format/nol-lebar yang menyamarkan kata (21.7-4, E-26)."""
    return "".join(ch for ch in unicodedata.normalize("NFKC", line) if unicodedata.category(ch) != "Cf")


def injection_lines(text: str) -> list[int]:
    """Nomor baris (mulai 1) yang cocok dengan salah satu pola, juga bila instruksi terpecah di dua baris berurutan."""
    lines = [_normalize(line) for line in text.splitlines()]
    single = [any(pattern.search(line) for pattern in INJECTION_PATTERNS) for line in lines]
    found = []
    for index, line in enumerate(lines):
        if single[index]:
            found.append(index + 1)
        elif index + 1 < len(lines) and not single[index + 1] and any(pattern.search(line + " " + lines[index + 1]) for pattern in INJECTION_PATTERNS):
            found.append(index + 1)  # instruksi terpecah di dua baris: dilaporkan di baris pertamanya
    return found
