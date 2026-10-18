"""Tes guard router: intent agenda kelas (REMINDER/TASK/CALENDAR_QUERY) sudah dihapus dan tidak boleh muncul lagi.

Tanpa jaringan/API. Jalankan dari Backend/ai: python test_router_guard.py
"""

import router
from router import classify_message

REMOVED_INTENTS = {"REMINDER_QUERY", "TASK_QUERY", "CALENDAR_QUERY"}


def _intent(message: str) -> str:
    return classify_message(message).intent


def test_payload_terjemahan_tidak_memicu_data_works() -> None:
    for message in (
        "Terjemahkan ke Inggris: Saya akan mengumpulkan laporan besok pagi.",
        "Translate to English: tugas saya sudah selesai",
        'Terjemahkan "jadwal kuliah dimulai besok" ke bahasa Inggris',
        "Tolong terjemahkan kalimat ini: agenda rapat hari ini",
        "Parafrase: deadline tugas minggu ini sudah dekat",
    ):
        hasil = classify_message(message)
        assert hasil.intent not in REMOVED_INTENTS, message
        assert hasil.needs_works_data is False, message


def test_intent_non_works_tidak_berubah() -> None:
    assert _intent("apa bunyi hukum Newton 1?") == "GENERAL_KNOWLEDGE"
    assert _intent("halo, apa kabar?") == "CASUAL_CHAT"
    assert _intent("") == "GENERAL_KNOWLEDGE"


def test_phase216_permintaan_umum_tidak_memicu_data_works() -> None:
    messages = (
        "Besok saya presentasi selama sepuluh menit, tetapi materinya belum tersusun. Apa yang saya kerjakan malam ini?",
        "Bantu susun jadwal belajar tujuh hari untuk ujian statistika.",
        "Saya sudah membuat daftar tugas untuk membersihkan kamar, tetapi bingung mulai dari mana.",
        "Buatkan email singkat untuk meminta penjadwalan ulang wawancara karena jadwal kuliah bentrok.",
        "Perbaiki kalimat ini supaya jelas: 'Dengan ini saya ingin memberikan informasi bahwa rapat yang dimana akan dilaksanakan besok sepertinya mengalami perubahan.'",
        "Ambil tanggal, tempat, dan penanggung jawab dari teks ini: 'Lokakarya akan diadakan pada 17 Agustus di Aula Selatan. Koordinator acara adalah Dina. Peserta diminta hadir sebelum pukul 08.30.'",
        "Dari catatan ini, tuliskan keputusan dan pekerjaan lanjutannya: 'Kami sepakat menggunakan ruang A. Rina mengecek proyektor sebelum Kamis. Anggaran konsumsi belum diputuskan. Andi menghubungi penyedia katering untuk meminta dua penawaran. Acara tetap Sabtu.'",
        "Beri ide cara merayakan ulang tahun yang sederhana tetapi tidak terasa seperti acara ulang tahun pada umumnya.",
        "Bagaimana menggabungkan konsep pameran foto dan pertukaran buku menjadi satu acara kecil?",
        "Saya ingin membuat jadwal belajar yang",
        "Saya punya tiga tugas, semuanya dikumpulkan besok, dan saya belum mulai.",
        "Bantu saya memilih jurusan kuliah, menyusun jadwal belajar, dan memperbaiki kebiasaan tidur. Saya bingung mulai dari mana.",
        "Buat jadwal untuk saya yang hanya bisa belajar pukul 19.00 sampai 20.00, tetapi sesi belajarnya harus dimulai pukul 21.00.",
        "Saya takut melakukan kesalahan saat berbicara di depan kelas besok.",
        "Saya menunda pekerjaan sampai mendekati tenggat lalu selalu kewalahan. Tolong tanggapi dengan terus terang, tetapi jangan merendahkan saya.",
        "Saya ingin membuat jadwal olahraga tiga kali seminggu.",
        "Untuk contoh jadwal, saya bisa belajar Senin dan Rabu pukul 19.00 selama satu jam, serta Sabtu pagi dua jam. Saya ingin fokus menulis.",
        "Saya merencanakan acara komunitas. Peserta 24 orang, anggaran 1,2 juta rupiah, tempat aula, durasi dua jam, tujuan berkenalan. Tolong catat batasannya untuk percakapan ini.",
        "aku ada tugas banyak trus bingung yg mana dulu soalnya deadline beda beda dan yg susah malah aku hindarin",
        "Cari jadwal hujan meteor berikutnya yang bisa diamati dari Indonesia dan gunakan sumber astronomi resmi.",
        "Aplikasi tugas kelompok saya kadang menampilkan daftar kosong setelah tombol simpan ditekan. Saya belum punya log. Bantu tentukan informasi dan langkah pemeriksaan awal.",
        "Fitur jadwal saya di website error, kenapa?",
    )
    for number, message in enumerate(messages, 1):
        hasil = classify_message(message)
        assert hasil.needs_works_data is False, (number, message, hasil.intent)
        assert hasil.intent not in REMOVED_INTENTS, (number, message)


def test_permintaan_agenda_dulu_kini_menjadi_intent_biasa() -> None:
    """Pesan yang dulu memicu retrieval agenda kelas sekarang diklasifikasi sebagai chat biasa (tool reminder tetap tersedia)."""
    for message in (
        "apa agenda saya besok?",
        "Tugas saya apa saja yang belum selesai?",
        "Ingatkan saya rapat jam 9 besok",
        "Tampilkan agenda minggu depan",
        "Jadwal kuliahku hari Kamis apa saja?",
    ):
        hasil = classify_message(message)
        assert hasil.intent not in REMOVED_INTENTS, (message, hasil.intent)
        assert hasil.needs_works_data is False, message


def test_modul_router_tidak_lagi_mengekspor_simbol_agenda_kelas() -> None:
    for name in ("WORKS_INTENTS", "is_works_data_request", "instruction_part", "REMINDER_KEYWORDS", "TASK_KEYWORDS", "CALENDAR_KEYWORDS"):
        assert not hasattr(router, name), name


if __name__ == "__main__":
    test_payload_terjemahan_tidak_memicu_data_works()
    test_intent_non_works_tidak_berubah()
    test_phase216_permintaan_umum_tidak_memicu_data_works()
    test_permintaan_agenda_dulu_kini_menjadi_intent_biasa()
    test_modul_router_tidak_lagi_mengekspor_simbol_agenda_kelas()
    print("OK")
