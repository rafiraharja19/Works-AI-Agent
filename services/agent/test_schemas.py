from pydantic import ValidationError

from schemas import (
    ComparisonCardArtifact,
    FeaturedCardArtifact,
    OptionsCardArtifact,
    RecipeArtifact,
    ChartArtifact,
    RecommendationCarouselArtifact,
    QuizArtifact,
)


featured_card = FeaturedCardArtifact(
    title="Pilihan terbaik",
    description="Pilihan yang paling sesuai untuk kebutuhan umum.",
)
assert featured_card.subtitle is None
assert featured_card.url is None

comparison_card = ComparisonCardArtifact(
    items=[
        {
            "name": "Opsi A",
            "attributes": [
                {"label": "Harga", "value": "Rp10.000"},
                {"label": "Kelebihan", "value": "Cepat"},
            ],
        },
        {
            "name": "Opsi B",
            "attributes": [
                {"label": "Harga", "value": "Rp15.000"},
                {"label": "Kelebihan", "value": "Lengkap"},
            ],
        },
    ],
)
assert len(comparison_card.items) == 2

try:
    ComparisonCardArtifact(
        items=[
            {
                "name": "Opsi A",
                "attributes": [
                    {"label": "Harga", "value": "Rp10.000"},
                    {"label": "Kelebihan", "value": "Cepat"},
                ],
            },
            {
                "name": "Opsi B",
                "attributes": [
                    {"label": "Kelebihan", "value": "Lengkap"},
                    {"label": "Harga", "value": "Rp15.000"},
                ],
            },
        ],
    )
    assert False, "comparison-card dengan urutan label berbeda harus gagal"
except ValidationError:
    pass

try:
    ComparisonCardArtifact(
        items=[
            {
                "name": "Opsi tunggal",
                "attributes": [{"label": "Harga", "value": "Rp10.000"}],
            },
        ],
    )
    assert False, "comparison-card dengan 1 item harus gagal"
except ValidationError:
    pass

options_card = OptionsCardArtifact(
    title="Pilih pendekatan",
    options=[
        {
            "title": "Pendekatan A",
            "description": "Cocok untuk kebutuhan cepat.",
            "bullets": ["Langkah 1", "Langkah 2"],
        },
        {
            "title": "Pendekatan B",
            "description": "Cocok untuk kebutuhan lengkap.",
            "bullets": ["Langkah 1", "Langkah 2"],
        },
    ],
)
assert len(options_card.options) == 2

try:
    OptionsCardArtifact(
        title="Opsi tunggal",
        options=[
            {
                "title": "Pendekatan A",
                "description": "Tidak cukup opsi.",
                "bullets": ["Langkah 1", "Langkah 2"],
            },
        ],
    )
    assert False, "options-card dengan 1 option harus gagal"
except ValidationError:
    pass

recipe = RecipeArtifact(
    title="Nasi goreng",
    ingredients=[{"name": "Nasi putih", "amount": "400 g"}],
    steps=[{"title": "Masak", "content": "Masak nasi hingga matang."}],
)
assert len(recipe.ingredients) == 1
assert len(recipe.steps) == 1

try:
    RecipeArtifact(
        title="Resep tanpa bahan",
        ingredients=[],
        steps=[{"title": "Masak", "content": "Tidak valid."}],
    )
    assert False, "recipe dengan ingredients kosong harus gagal"
except ValidationError:
    pass

chart = ChartArtifact(
    title="Penjualan per kuartal",
    chart_kind="bar",
    categories=["Q1", "Q2", "Q3"],
    series=[
        {"name": "Produk A", "values": [120, 145, 168]},
        {"name": "Produk B", "values": [80, 95, 110]},
    ],
)
assert chart.chart_kind == "bar"
assert len(chart.series) == 2

try:
    ChartArtifact(
        categories=["Q1", "Q2", "Q3"],
        series=[{"name": "Produk A", "values": [120, 145]}],
    )
    assert False, "chart dengan panjang series.values berbeda harus gagal"
except ValidationError:
    pass

try:
    ChartArtifact(
        chart_kind="pie",
        categories=["A", "B", "C"],
        series=[
            {"name": "Produk A", "values": [120, 145, 168]},
            {"name": "Produk B", "values": [80, 95, 110]},
        ],
    )
    assert False, "pie dengan 2 series harus gagal"
except ValidationError:
    pass

pie_chart = ChartArtifact(
    chart_kind="pie",
    categories=["A", "B", "C"],
    series=[{"name": "Distribusi", "values": [120, 145, 168]}],
)
assert pie_chart.chart_kind == "pie"

default_chart = ChartArtifact(
    categories=["A", "B", "C"],
    series=[{"name": "Produk A", "values": [120, 145, 168]}],
)
assert default_chart.chart_kind == "bar"

recommendation_carousel = RecommendationCarouselArtifact(
    items=[{"name": "Notion", "blurb": "Cocok untuk catatan terstruktur."}],
)
assert len(recommendation_carousel.items) == 1

recommendation_carousel_six_items = RecommendationCarouselArtifact(
    items=[
        {"name": f"Rekomendasi {index}", "blurb": "Deskripsi singkat."}
        for index in range(1, 7)
    ],
)
assert len(recommendation_carousel_six_items.items) == 6

try:
    RecommendationCarouselArtifact(items=[])
    assert False, "recommendation-carousel dengan items kosong harus gagal"
except ValidationError:
    pass

try:
    RecommendationCarouselArtifact(
        items=[
            {"name": f"Rekomendasi {index}", "blurb": "Deskripsi singkat."}
            for index in range(1, 8)
        ],
    )
    assert False, "recommendation-carousel dengan 7 items harus gagal"
except ValidationError:
    pass

quiz = QuizArtifact(
    title="Kuis Python Dasar",
    questions=[
        {
            "id": "q1",
            "prompt": "Tipe data untuk teks di Python adalah?",
            "options": [
                {"id": "a", "text": "int"},
                {"id": "b", "text": "str"},
                {"id": "c", "text": "bool"},
            ],
            "correct_option_id": "b",
            "explanation": "str digunakan untuk menyimpan teks.",
        }
    ],
)
assert len(quiz.questions) == 1

try:
    QuizArtifact(
        title="Kuis tidak valid",
        questions=[
            {
                "id": "q1",
                "prompt": "Pertanyaan",
                "options": [
                    {"id": "a", "text": "A"},
                    {"id": "b", "text": "B"},
                ],
                "correct_option_id": "c",
                "explanation": "Penjelasan.",
            }
        ],
    )
    assert False, "correct_option_id yang tidak cocok harus gagal"
except ValidationError:
    pass

try:
    QuizArtifact(
        title="Kuis tidak valid",
        questions=[
            {
                "id": "q1",
                "prompt": "Pertanyaan",
                "options": [
                    {"id": "a", "text": "A"},
                    {"id": "a", "text": "B"},
                ],
                "correct_option_id": "a",
                "explanation": "Penjelasan.",
            }
        ],
    )
    assert False, "id opsi duplikat harus gagal"
except ValidationError:
    pass

try:
    QuizArtifact(title="Kuis kosong", questions=[])
    assert False, "quiz dengan questions kosong harus gagal"
except ValidationError:
    pass

try:
    QuizArtifact(
        title="Kuis terlalu panjang",
        questions=[
            {
                "id": f"q{index}",
                "prompt": "Pertanyaan",
                "options": [
                    {"id": "a", "text": "A"},
                    {"id": "b", "text": "B"},
                ],
                "correct_option_id": "a",
                "explanation": "Penjelasan.",
            }
            for index in range(1, 12)
        ],
    )
    assert False, "quiz dengan 11 questions harus gagal"
except ValidationError:
    pass

try:
    QuizArtifact(
        title="Kuis tidak valid",
        questions=[
            {
                "id": "q1",
                "prompt": "Pertanyaan",
                "options": [{"id": "a", "text": "A"}],
                "correct_option_id": "a",
                "explanation": "Penjelasan.",
            }
        ],
    )
    assert False, "question dengan satu opsi harus gagal"
except ValidationError:
    pass

print("OK — semua assert schemas lolos")
