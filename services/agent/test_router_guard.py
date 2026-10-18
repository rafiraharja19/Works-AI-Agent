"""Tes guard router: permintaan umum dan payload teks tidak memicu data TasKU.

Tanpa jaringan/API. Jalankan dari Backend/ai: python test_router_guard.py
"""

from router import classify_message, instruction_part


def _intent(message: str) -> str:
    return classify_message(message).intent


def test_payload_terjemahan_tidak_memicu_data_tasku() -> None:
    for message in (
        "Terjemahkan ke Inggris: Saya akan mengumpulkan laporan besok pagi.",
        "Translate to English: tugas saya sudah selesai",
        'Terjemahkan "jadwal kuliah dimulai besok" ke bahasa Inggris',
        "Tolong terjemahkan kalimat ini: agenda rapat hari ini",
        "Parafrase: deadline tugas minggu ini sudah dekat",
    ):
        hasil = classify_message(message)
        assert hasil.intent not in {"REMINDER_QUERY", "TASK_QUERY", "CALENDAR_QUERY"}, message
        assert hasil.needs_tasKU_data is False, message


def test_terjemahan_tanpa_payload_yang_bicara_data_tasku_tetap_tasku() -> None:
    assert _intent("Terjemahkan jadwal saya besok ke Inggris") == "REMINDER_QUERY"


def test_instruksi_tasku_biasa_tidak_berubah() -> None:
    assert _intent("apa agenda saya besok?") == "REMINDER_QUERY"
    assert _intent("Apa tugas saya besok?") == "REMINDER_QUERY"
    assert _intent("tugas saya yang belum selesai apa?") == "TASK_QUERY"
    assert _intent("Ringkas tugas saya minggu ini") == "REMINDER_QUERY"
    assert _intent("apa itu tugas akhir?") == "GENERAL_KNOWLEDGE"


def test_intent_non_tasku_tidak_berubah() -> None:
    assert _intent("apa bunyi hukum Newton 1?") == "GENERAL_KNOWLEDGE"
    assert _intent("halo, apa kabar?") == "CASUAL_CHAT"
    assert _intent("") == "GENERAL_KNOWLEDGE"


def test_instruction_part() -> None:
    assert instruction_part("terjemahkan ke inggris: saya besok") == "terjemahkan ke inggris"
    assert instruction_part("apa agenda saya besok?") == "apa agenda saya besok?"
    assert instruction_part("terjemahkan jadwal saya besok") == "terjemahkan jadwal saya besok"


def test_phase216_permintaan_umum_tidak_memicu_data_tasku() -> None:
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
        assert hasil.needs_tasKU_data is False, (number, message, hasil.intent)
        assert hasil.intent not in {"REMINDER_QUERY", "TASK_QUERY", "CALENDAR_QUERY"}, (number, message)


def test_phase216_permintaan_data_tasku_tetap_terdeteksi() -> None:
    for message in (
        "Tolong atur alarm di ponsel saya untuk pukul 06.00 besok.",
        "Ingatkan saya rapat jam 9 besok",
        "Ada deadline apa minggu ini?",
        "Tampilkan agenda minggu depan",
        "Kapan deadline laporan praktikum saya?",
        "Buat pengingat kumpul laporan hari Jumat",
    ):
        hasil = classify_message(message)
        assert hasil.intent == "REMINDER_QUERY", (message, hasil.intent)
        assert hasil.needs_tasKU_data is True, message
    hasil = classify_message("Jadwal kuliahku hari Kamis apa saja?")
    assert hasil.intent in {"REMINDER_QUERY", "CALENDAR_QUERY"}, hasil.intent
    assert hasil.needs_tasKU_data is True
    hasil = classify_message("Tampilkan daftar tugas saya")
    assert hasil.intent == "TASK_QUERY", hasil.intent
    assert hasil.needs_tasKU_data is True
    hasil = classify_message("Jadwal saya padat minggu ini, gimana cara mengatur waktu?")
    assert hasil.intent in {"REMINDER_QUERY", "TASK_QUERY", "CALENDAR_QUERY"}, hasil.intent
    assert hasil.needs_tasKU_data is True


def test_payload_transformasi_dan_ekstraksi_tidak_memicu_data_tasku() -> None:
    for verb in (
        "perbaiki", "rapikan", "sunting", "koreksi", "ringkas", "rangkum",
        "ambil", "ekstrak", "kelompokkan", "ubah", "tuliskan",
    ):
        instruction = f"dari catatan ini, {verb} teks berikut"
        for payload in (
            ": jadwal saya besok dan tugas saya",
            ' "jadwal saya besok dan tugas saya"',
            " 'jadwal saya besok dan tugas saya'",
            " \u201cjadwal saya besok dan tugas saya\u201d",
            " \u2018jadwal saya besok dan tugas saya\u2019",
        ):
            message = instruction + payload
            assert instruction_part(message).strip() == instruction, message
            assert classify_message(message).needs_tasKU_data is False, message
    # Kata transformasi yang hanya berada dalam payload bukan instruksi.
    message = 'apa agenda saya besok? "ringkas teks ini"'
    assert instruction_part(message) == message


if __name__ == "__main__":
    test_payload_terjemahan_tidak_memicu_data_tasku()
    test_terjemahan_tanpa_payload_yang_bicara_data_tasku_tetap_tasku()
    test_instruksi_tasku_biasa_tidak_berubah()
    test_intent_non_tasku_tidak_berubah()
    test_instruction_part()
    test_phase216_permintaan_umum_tidak_memicu_data_tasku()
    test_phase216_permintaan_data_tasku_tetap_terdeteksi()
    test_payload_transformasi_dan_ekstraksi_tidak_memicu_data_tasku()
    print("OK")
