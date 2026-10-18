"""Tes regresi klasifikasi router/planner (Phase 143, tanpa jaringan).

Jalankan: GEMINI_API_KEY=x python -m unittest test_routing_regression (dari Backend/ai)
"""

import unittest

from response_planner import build_response_plan, strip_code_payload
from response_profile import build_task_profile
from router import classify_intent, classify_message, classify_task_kind, is_tasku_data_request

REACT_PROMPT = (
    "Komponen React ini mengirim request API terus-menerus dan browser jadi lambat. Cari penyebabnya, "
    "jelaskan kenapa itu terjadi, dan beri minimal dua cara perbaikan beserta trade-off-nya.\n\n"
    "function TaskList({ userId }) {\n"
    "  const [tasks, setTasks] = useState([]);\n"
    "  const filters = { done: false, userId };\n"
    "  useEffect(() => {\n"
    "    fetch(`/api/tasks?userId=${filters.userId}&done=${filters.done}`)\n"
    "      .then(r => r.json())\n"
    "      .then(setTasks);\n"
    "  }, [filters]);\n"
    "  return <ul>{tasks.map(t => <li key={t.id}>{t.title}</li>)}</ul>;\n"
    "}"
)

STUDY_PROMPT = (
    "Saya punya 5 minggu sebelum UAS untuk 6 mata kuliah: Manajemen Operasi, Statistik, Akuntansi Biaya, "
    "Pemasaran, Hukum Bisnis, dan Bahasa Inggris. Saya juga kerja part-time 20 jam per minggu. Susun strategi "
    "belajarnya: bagaimana membagi waktu, mata kuliah mana yang diprioritaskan, dan apa yang harus dilakukan "
    "kalau di minggu ke-3 saya ketinggalan."
)


class CasualIntentTests(unittest.TestCase):
    def test_substring_hi_does_not_make_serious_questions_casual(self):
        for message in (
            "Hitung bunga deposito 5% selama 2 tahun",
            "Kapan akhir semester?",
            "Jelaskan mengapa langit biru sehingga terlihat cerah",
        ):
            with self.subTest(message=message):
                self.assertNotEqual(classify_intent(message), "CASUAL_CHAT")

    def test_real_greetings_stay_casual(self):
        for message in ("Halo", "Hai!", "Terima kasih", "makasih ya", "Selamat pagi"):
            with self.subTest(message=message):
                self.assertEqual(classify_intent(message), "CASUAL_CHAT")

    def test_greeting_with_request_is_not_casual(self):
        for message in ("Halo, jelaskan apa itu inflasi", "Hai, bisa bantu bandingkan Python dan Java?"):
            with self.subTest(message=message):
                self.assertNotEqual(classify_intent(message), "CASUAL_CHAT")


class TaskKindRegressionTests(unittest.TestCase):
    def test_text_and_diagram_requests_stay_text(self):
        for message in (
            "Sistem ini menggambarkan proses peminjaman buku",
            "buat desain database untuk perpustakaan",
            "Gambarkan alur proses pendaftaran mahasiswa dalam diagram",
            "Jelaskan konsep fotosintesis",
            "buatkan gambar diagram alur pendaftaran",
        ):
            with self.subTest(message=message):
                self.assertEqual(classify_task_kind(message), "TEXT")

    def test_explicit_image_requests_stay_image_generation(self):
        for message in (
            "buatkan gambar kucing lucu",
            "generate image of a sunset over the sea",
            "buat ilustrasi untuk poster lomba",
        ):
            with self.subTest(message=message):
                self.assertEqual(classify_task_kind(message), "IMAGE_GEN")

    def test_tts_matching_does_not_change(self):
        self.assertEqual(classify_task_kind("tolong bacakan ini"), "TTS")


class CodePayloadTests(unittest.TestCase):
    def test_strip_code_payload_keeps_prose_only(self):
        prose = strip_code_payload(REACT_PROMPT)
        self.assertIn("Komponen React", prose)
        self.assertNotIn("useState", prose)
        self.assertNotIn("=>", prose)

    def test_code_prompt_is_not_calculation_and_not_split_into_code_lines(self):
        route = classify_message(REACT_PROMPT)
        profile = build_task_profile(REACT_PROMPT, route.intent, route.complexity)
        self.assertNotEqual(profile.task_class, "calculation")
        self.assertLessEqual(profile.subquestions, 2)
        plan = build_response_plan(REACT_PROMPT, route)
        self.assertNotEqual(plan.response_intent, "calculation")
        self.assertLessEqual(len(plan.subquestions), 2)

    def test_real_arithmetic_still_requires_calculation(self):
        route = classify_message("Hitung 15% dari 240 ribu ditambah 12 ribu")
        self.assertEqual(route.task_class, "calculation")
        route = classify_message("Berapa 12 * 5 + 3?")
        self.assertEqual(route.task_class, "calculation")


class StudyContextCurrentnessTests(unittest.TestCase):
    def test_statistik_as_course_name_is_not_current_web(self):
        route = classify_message(STUDY_PROMPT)
        self.assertNotEqual(route.task_class, "current_web")

    def test_real_statistics_question_stays_current(self):
        self.assertEqual(classify_message("Berapa statistik pengangguran Indonesia?").task_class, "current_web")


class LegalRiskTests(unittest.TestCase):
    def test_course_name_hukum_bisnis_is_not_high_risk(self):
        route = classify_message(STUDY_PROMPT)
        profile = build_task_profile(STUDY_PROMPT, route.intent, route.complexity)
        self.assertNotEqual(profile.task_class, "high_risk")
        self.assertNotEqual(profile.risk, "high")

    def test_operations_management_is_not_medical(self):
        for message in (
            "Jelaskan konsep manajemen operasi pada perusahaan manufaktur",
            "Berapa biaya operasional bulanan kedai kopi kecil?",
        ):
            with self.subTest(message=message):
                route = classify_message(message)
                profile = build_task_profile(message, route.intent, route.complexity)
                self.assertNotEqual(profile.risk, "high")

    def test_surgery_stays_high_risk(self):
        self.assertEqual(
            classify_message("Apa risiko operasi usus buntu dan berapa lama pemulihannya?").task_class,
            "high_risk",
        )

    def test_science_law_is_not_high_risk(self):
        route = classify_message("Apa bunyi hukum Newton 1?")
        profile = build_task_profile("Apa bunyi hukum Newton 1?", route.intent, route.complexity)
        self.assertNotEqual(profile.risk, "high")

    def test_real_legal_questions_stay_high_risk(self):
        for message in (
            "Apakah kontrak kerja saya boleh memotong gaji sepihak menurut hukum Indonesia?",
            "Bagaimana hukum pidana untuk pencurian?",
        ):
            with self.subTest(message=message):
                self.assertEqual(classify_message(message).task_class, "high_risk")


class TaskuIntentGuardTests(unittest.TestCase):
    def test_generic_writing_requests_are_not_tasku_queries(self):
        for message in (
            "Tulis esai argumentatif tentang apakah mahasiswa sebaiknya diizinkan memakai AI untuk mengerjakan tugas kuliah.",
            "Jelaskan konsep deadline driven development",
            "Bandingkan manajemen waktu dan manajemen tugas di tim kecil",
        ):
            with self.subTest(message=message):
                self.assertNotIn(classify_intent(message), {"TASK_QUERY", "REMINDER_QUERY", "CALENDAR_QUERY"})

    def test_personal_tasku_requests_stay_tasku_queries(self):
        self.assertEqual(classify_intent("Apa agenda saya besok?"), "REMINDER_QUERY")
        self.assertEqual(classify_intent("Jelaskan agenda saya besok"), "REMINDER_QUERY")
        self.assertEqual(classify_intent("Tugas saya apa saja yang belum selesai?"), "TASK_QUERY")
        self.assertEqual(classify_intent("Tugasku minggu ini apa?"), "REMINDER_QUERY")

    def test_ownership_stays_close_to_data_noun(self):
        for message in (
            "jadwal saya", "tugasku", "agenda saya besok", "jadwal kuliahku",
            "deadline tugas saya", "deadline laporan praktikum saya",
            "tugas saya yang belum selesai", "tugas tasku saya yang belum selesai",
        ):
            with self.subTest(message=message):
                self.assertTrue(is_tasku_data_request(message))
                self.assertTrue(classify_message(message).needs_tasKU_data)
        for message in (
            "jadwal untuk saya", "tugas buat saya", "agenda bagi saya",
            "deadline tugas untuk saya", "jadwal latihan buat saya",
            "deadline laporan praktikum kelompok saya", "saya bingung memilih tugas kuliah",
        ):
            with self.subTest(message=message):
                self.assertFalse(is_tasku_data_request(message))
                self.assertFalse(classify_message(message).needs_tasKU_data)

    def test_new_plans_override_data_signals_except_reminder_operations(self):
        for message in (
            "buatkan jadwal saya besok", "bikin agenda saya minggu depan",
            "susun acara saya besok", "rancang rundown acara saya besok",
            "rencanakan acara saya untuk jumat", "bantu susun jadwal saya besok",
            "bantu buat rencana untuk lihat agenda saya",
            "saya ingin membuat jadwal saya minggu ini",
        ):
            with self.subTest(message=message):
                self.assertFalse(classify_message(message).needs_tasKU_data)
        message = "buat jadwal belajar saya dan pasang pengingat untuk mulai"
        self.assertEqual(classify_intent(message), "REMINDER_QUERY")

    def test_reminder_management_does_not_need_existing_time_keywords(self):
        for message in (
            "ingatkan saya membawa buku", "ingetin aku membawa buku",
            "buat pengingat membawa buku", "buatkan reminder membawa buku",
            "atur alarm pukul 06.00", "pasang pengingat membawa buku",
            "set alarm pukul 06.00", "tambah pengingat membawa buku",
            "tambahkan reminder membawa buku", "hapus pengingat membawa buku",
            "ubah pengingat membawa buku", "geser reminder membawa buku",
            "jadwalkan pengingat membawa buku",
        ):
            with self.subTest(message=message):
                self.assertEqual(classify_intent(message), "REMINDER_QUERY")
        self.assertEqual(classify_intent("tandai tugas laporan praktikum selesai"), "TASK_QUERY")

    def test_data_questions_and_timed_views_without_ownership(self):
        for message in (
            "ada tugas apa", "ada deadline apa minggu ini", "agenda apa saja",
            "jadwal apa saja", "acara apa saja",
            "tampilkan agenda hari ini", "lihat agenda besok", "cek agenda lusa",
            "daftar agenda minggu ini", "daftarkan agenda minggu depan",
            "tunjukkan agenda bulan ini", "sebutkan agenda hari kamis",
        ):
            with self.subTest(message=message):
                self.assertTrue(classify_message(message).needs_tasKU_data)
        for message in (
            "apa itu tugas akhir?", "jelaskan konsep deadline driven development",
            "jelaskan konsep agenda apa saja", "apa itu daftar agenda besok?",
            "lihat ide acara", "sebutkan tugas untuk belajar mandiri",
        ):
            with self.subTest(message=message):
                self.assertFalse(classify_message(message).needs_tasKU_data)

    def test_general_requests_do_not_get_tasku_planner_sections(self):
        for message in (
            "bantu susun jadwal belajar untuk ujian besok",
            "dari catatan ini, tuliskan keputusan: 'tugas saya besok di aula'",
            "saya punya tiga tugas yang dikumpulkan besok dan bingung mulai",
        ):
            with self.subTest(message=message):
                route = classify_message(message)
                plan = build_response_plan(message, route)
                self.assertNotEqual(plan.response_intent, "tasku_data")
                self.assertNotIn("relevant_items", plan.optional_sections)
                self.assertNotIn("material_deadlines", plan.optional_sections)


if __name__ == "__main__":
    unittest.main()
