import re
from datetime import datetime
from dataclasses import dataclass, field
from typing import Annotated, Any, List, Literal, Optional, Set, Union

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from safe_math import validate_expression
from response_telemetry import ResponseLifecycleStatus, ResponseTerminationCause


@dataclass
class RouteResult:
    """
    Hasil klasifikasi dan routing AI.
    """

    intent: str
    complexity: str
    model: str
    task_kind: str = "TEXT"
    # Phase 5 (routing berbasis bukti); semua opsional agar pemanggil lama tetap valid.
    task_class: str = "unclassified"
    route_reason: str = ""
    routing_mode: str = "legacy"
    route_status: str = ""
    response_profile: str = "standard"
    max_output_tokens: Optional[int] = None
    fallback_model: Optional[str] = None
    fallback_models: tuple[str, ...] = ()
    fallback_verified: bool = False
    # Phase 6 (quality gate adaptif)
    gate_level: str = "direct"
    gate_reasons: tuple = ()
    task_risk: str = "low"
    needs_calculation: bool = False
    currentness: str = "stable_or_unspecified"
    # Phase 144: kebiasaan ringkas terpelajar (Phase 145); default semua pengguna = jawaban lengkap berlapis.
    prefers_brief: bool = False

    def __post_init__(self) -> None:
        if self.fallback_models:
            normalized = tuple(dict.fromkeys(m for m in self.fallback_models if m and m != self.model))
            self.fallback_models = normalized
            self.fallback_model = normalized[0] if normalized else None
        elif self.fallback_model and self.fallback_model != self.model:
            self.fallback_models = (self.fallback_model,)
        else:
            self.fallback_model = None
            self.fallback_models = ()


@dataclass
class ContextResult:
    """
    Context percakapan yang sudah dipilih
    oleh context manager.
    """

    recent_history: list
    current_intent: Optional[str] = None
    summary: Optional[str] = None
    history_budget: Optional[int] = None  # anggaran yang dipakai; ringkasan latar memakai nilai sama (31c.1)


@dataclass(frozen=True)
class ResponseSubquestion:
    """Satu bagian material yang wajib dicakup oleh jawaban."""

    id: str
    text: str
    keywords: tuple[str, ...]
    material: bool = True


@dataclass(frozen=True)
class ResponsePlan:
    """Kontrak internal penyusunan jawaban sebelum model menulis teks."""

    version: str
    response_intent: str
    subquestions: tuple[ResponseSubquestion, ...]
    audience_level: str
    detail_profile: str
    currentness: str
    risk_level: str
    requires_web_search: bool
    requires_file: bool
    requires_calculation: bool
    output_mode: str
    ambiguity_strategy: str
    optional_sections: tuple[str, ...]
    use_headings: bool
    include_conclusion: bool
    completion_checks: tuple[str, ...]
    # "required" bila konsep punya struktur (proses/relasi/hierarki/arsitektur) dan sebaiknya disertai satu visual teks.
    visual_aid: str = "none"
    explicit_limits: Optional[dict] = None
    # Phase 280A: defaults preserve plans constructed by legacy callers.
    depth_policy: str = "legacy"
    length_profile: str = "standard"
    reading_level: str = "normal"
    artifact_hint: tuple[str, ...] = ()
    code_example: str = "none"
    clarify_policy: str = "never"
    requirement_contract: tuple[str, ...] = ()


@dataclass(frozen=True)
class CoverageResult:
    """Hasil pemeriksaan coverage deterministik terhadap response plan."""

    passed: bool
    covered_ids: tuple[str, ...]
    missing_ids: tuple[str, ...]
    material_failures: tuple[str, ...]


@dataclass
class PromptResult:
    """Prompt multi-turn yang siap dikonversi oleh Gemini client."""

    system_instruction: str
    contents: list
    response_plan: Optional[ResponsePlan] = None
    prompt_version: Optional[str] = None
    prompt_hash: Optional[str] = None
    # Phase 286: modul instruksi dinamis yang dikirim giliran ini (kosong = teks utuh/legacy).
    prompt_modules: tuple = ()
    # Phase 281C-BE: metadata publik aman; bukan konten pesan yang dipersist.
    response_outline: Optional[dict] = None
    # 15.3-a: panjang awalan system_instruction yang sama antar-giliran (nama, preferensi, ringkasan, berkas tersimpan); tanggal/jam ada paling akhir.
    stable_prefix_chars: int = 0


@dataclass
class FileContext:
    """
    Context file yang akan diberikan ke generation model.
    """

    available: bool = False
    name: Optional[str] = None
    mime_type: Optional[str] = None
    instruction: Optional[str] = None
    # Phase 8: SEMUA berkas giliran ini ({index, name, mime_type}) dan catatan pemilihan berkas.
    files: list = field(default_factory=list)
    selection_note: Optional[str] = None
    # 34.9: salah satu lampiran teks memuat tag `untrusted_web_content` (konten web dari tab browser).
    web_tagged: bool = False

    @classmethod
    def from_gemini_file(cls, gemini_file, instruction: Optional[str] = None) -> "FileContext":
        """Bangun konteks dari objek file Gemini yang sudah di-resolve (jalur
        file_reference), supaya prompt tidak menyatakan "No file was provided."
        padahal file ikut dikirim ke model."""

        return cls(
            available=True,
            name=getattr(gemini_file, "display_name", None) or getattr(gemini_file, "name", None),
            mime_type=getattr(gemini_file, "mime_type", None),
            instruction=instruction,
        )


class CarouselSlide(BaseModel):
    title: str
    content: str
    stepNumber: Optional[int] = None
    estimatedTime: Optional[str] = None
    checklist: Optional[List[str]] = None
    warning: Optional[str] = None
    codeBlock: Optional[str] = None


class CarouselArtifact(BaseModel):
    type: Literal["carousel"] = "carousel"
    schema_version: str = "1.0"
    title: str
    description: Optional[str] = None
    slides: List[CarouselSlide] = Field(min_length=3)


class TableChart(BaseModel):
    kind: str
    x: str
    series: List[str]


class TableArtifact(BaseModel):
    type: Literal["table"] = "table"
    schema_version: str = "1.0"
    title: str
    columns: List[str]
    rows: List[List[str]]
    chart: Optional[TableChart] = None

    @model_validator(mode="after")
    def _check_row_lengths(self):
        expected = len(self.columns)
        for row in self.rows:
            if len(row) != expected:
                raise ValueError(
                    "Setiap rows harus sepanjang columns."
                )
        return self


class AskUserQuestionOption(BaseModel):
    label: str
    description: Optional[str] = None
    preview: Optional[str] = None
    id: Optional[str] = Field(default=None, max_length=64)  # 14b.B2a: id stabil; jawaban boleh memakai id atau label
    tone: Optional[Literal["primary", "danger", "neutral"]] = None


class AskUserQuestionDetail(BaseModel):
    """Blok detail kartu (kode/diff/perintah/jalur/teks), terpisah dari teks pertanyaan agar tidak ikut terpotong."""

    type: Literal["code", "diff", "command", "path", "text"]
    language: Optional[str] = Field(default=None, max_length=20)
    text: str = Field(max_length=100_000)


class AskUserQuestionConnect(BaseModel):
    """Data kartu Connect (26c). Hanya nama env, tidak pernah nilainya."""

    server: str = Field(max_length=32)
    name: str = Field(max_length=64)
    host: str = Field(max_length=100)
    state: Literal["sign_in", "missing_env", "approve", "install"]
    missing_env: List[str] = Field(default_factory=list)
    transport: Optional[Literal["stdio", "http"]] = None
    command: Optional[str] = Field(default=None, max_length=2048)
    auth: Optional[Literal["none", "oauth"]] = None
    env: Optional[List[str]] = None
    api_hosts: Optional[List[str]] = None
    source: Optional[Literal["catalog", "installed"]] = None
    reapproval: Optional[bool] = None


class AskUserQuestionItem(BaseModel):
    question: str
    header: str = Field(max_length=12)
    multiSelect: bool = False
    rank: bool = False
    # Kalau diisi, pertanyaan ini input bebas ketik (bukan choice-based) --
    # "options" HARUS kosong dan multiSelect/rank HARUS false. Jawabannya
    # ditampung di AskUserQuestionAnswer.other_text yang sudah ada (field
    # itu sudah bertipe teks bebas, tidak perlu field baru di sisi jawaban).
    input_type: Optional[Literal["text", "number", "date"]] = None
    options: List[AskUserQuestionOption] = Field(default_factory=list, max_length=4)
    # 14b.B2a: metadata kartu. Hanya sistem yang mengisinya (kartu izin/rencana); isian dari model dibuang oleh `sanitize_model_ask_args`.
    kind: Optional[Literal["question", "approval", "plan", "connect"]] = None
    summary: Optional[str] = Field(default=None, max_length=400)
    tool: Optional[str] = Field(default=None, max_length=100)
    target: Optional[str] = Field(default=None, max_length=500)
    reason: Optional[str] = Field(default=None, max_length=300)
    expires_at: Optional[str] = Field(default=None, max_length=40)
    detail: Optional[AskUserQuestionDetail] = None
    connect: Optional[AskUserQuestionConnect] = None

    @model_validator(mode="after")
    def _check_shape(self):
        if self.input_type is not None:
            if self.options:
                raise ValueError(
                    "Pertanyaan dengan input_type tidak boleh punya options."
                )
            if self.multiSelect or self.rank:
                raise ValueError(
                    "input_type tidak kompatibel dengan multiSelect/rank."
                )
        else:
            if len(self.options) < 2:
                raise ValueError(
                    "Pertanyaan choice-based (tanpa input_type) butuh minimal 2 options."
                )
            if self.multiSelect and self.rank:
                raise ValueError("multiSelect dan rank tidak boleh true bersamaan.")
        return self


class AskUserQuestionArgs(BaseModel):
    """Validasi bentuk `function_call.args` untuk tool ask_user_question."""

    questions: List[AskUserQuestionItem] = Field(min_length=1, max_length=4)


class AskUserQuestionAnswer(BaseModel):
    question: str = Field(max_length=4000)
    selected: List[Annotated[str, Field(max_length=500)]] = Field(default_factory=list, max_length=8)  # id atau label opsi (14b.B2g)
    other_text: Optional[str] = Field(default=None, max_length=2000)


class AskUserQuestionResponseRequest(BaseModel):
    pending_id: str
    answers: List[AskUserQuestionAnswer] = Field(min_length=1)


class ConversationTreeTargetRequest(BaseModel):
    message_id: str = Field(min_length=1)


class ResearchCreateRequest(BaseModel):
    """Permintaan membuat job riset tersimpan; incognito tidak punya ID percakapan."""

    model_config = ConfigDict(extra="forbid")

    conversation_id: str = Field(min_length=1)
    request_message_id: Optional[str] = Field(default=None, min_length=1)
    query: str = Field(min_length=1, max_length=20_000)
    options: dict[str, Any] = Field(default_factory=dict)
    idempotency_key: str = Field(min_length=1, max_length=200)


class ResearchSubquestion(BaseModel):
    """Satu unit riset yang dapat dicari dan dicatat secara mandiri."""

    id: str = Field(min_length=1, max_length=64, pattern=r"^[a-z][a-z0-9_-]*$")
    question: str = Field(min_length=8, max_length=600)
    keywords: List[str] = Field(min_length=1, max_length=6)
    source_types: List[str] = Field(min_length=1, max_length=4)
    time_range: Optional[str] = Field(default=None, max_length=120)

    @field_validator("keywords", "source_types")
    @classmethod
    def _non_empty_items(cls, values: List[str]) -> List[str]:
        cleaned = [value.strip() for value in values if isinstance(value, str) and value.strip()]
        if not cleaned:
            raise ValueError("Daftar tidak boleh kosong.")
        return cleaned


class ResearchPlan(BaseModel):
    """Output JSON tervalidasi dari panggilan perencanaan Deep Research."""

    subquestions: List[ResearchSubquestion] = Field(min_length=2)


class ResearchClaimDraft(BaseModel):
    """Satu klaim model sebelum passage/source dinormalisasi server."""

    claim: str = Field(min_length=1)
    passage_ids: List[str] = Field(min_length=1)
    date: Optional[str] = None


class ResearchClaims(BaseModel):
    """Output JSON terstruktur tahap noting Deep Research."""

    claims: List[ResearchClaimDraft] = Field(default_factory=list)


class ActionOperation(BaseModel):
    id: str
    kind: Literal["create", "update", "complete", "delete"]
    resource: Literal["personal_reminder"]
    summary: str
    payload: dict


class ActionArtifact(BaseModel):
    type: Literal["action"] = "action"
    schema_version: str = "1.0"
    operations: List[ActionOperation] = Field(min_length=1)


class ActionPayloadOverride(BaseModel):
    """Perubahan field reminder dari kartu action, tanpa field tambahan."""

    model_config = ConfigDict(extra="forbid", strict=True)

    title: str | None = None
    detail: str | None = None
    category: str | None = None
    due_at: str | None = None

    @field_validator("due_at")
    @classmethod
    def _validate_due_at(cls, value: str | None) -> str | None:
        # Aturan sama dengan tools_reminders._parse_due_at, tanpa mengimpor klien DB.
        if not value:
            return None
        try:
            datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError as exc:
            raise ValueError("due_at harus berupa tanggal/waktu ISO 8601.") from exc
        return value


class ActionDecision(BaseModel):
    id: str
    decision: Literal["approve", "reject"]
    payload_override: ActionPayloadOverride | None = None


class ActionResponseRequest(BaseModel):
    conversation_id: str
    message_id: str
    decisions: List[ActionDecision] = Field(min_length=1)


class QuickCreateReminderRequest(BaseModel):
    title: str
    detail: Optional[str] = None
    category: Optional[str] = None
    due_at: Optional[str] = None


class TtsRequest(BaseModel):
    text: str = Field(max_length=200_000)  # batas badan permintaan; teks lebih panjang dari TTS_MAX_CHARS dipotong di router (21.9-2, R-03)


class DocumentExportRequest(BaseModel):
    title: str = "Dokumen"
    content: str = Field(min_length=1, max_length=200_000)
    format: Literal["pdf", "docx"]


class TableExportRequest(BaseModel):
    title: str = "Tabel"
    columns: List[str] = Field(min_length=1, max_length=20)
    rows: List[List[str]] = Field(default_factory=list, max_length=5000)

    @model_validator(mode="after")
    def _check_row_lengths(self):
        expected = len(self.columns)
        for row in self.rows:
            if len(row) != expected:
                raise ValueError(
                    "Setiap row harus punya jumlah kolom yang sama dengan columns."
                )
        return self


class ArtifactSource(BaseModel):
    """Asal artifact (14b.B3f): ``plugin``/``skill``/``model`` dan namanya; UI menampilkan "From <name>"."""

    type: Literal["plugin", "skill", "model"]
    name: str = Field(max_length=100)


class RawArtifact(BaseModel):
    """Untuk web-app/document/diagram -- body mentah (bukan JSON)."""

    type: Literal["web-app", "document", "diagram"]
    schema_version: str = "1.0"
    title: Optional[str] = None
    content: str
    # Hanya relevan untuk web-app: "inline" (default) dirender langsung di
    # kolom chat, "panel" dirender sebagai card kecil yang auto-buka panel
    # kanan (dipakai untuk widget eksploratif seperti peta/dashboard yang
    # butuh ruang lebih). document/diagram mengabaikan field ini -- keduanya
    # selalu inline di frontend terlepas dari nilainya.
    display_hint: Literal["inline", "panel"] = "inline"
    source: Optional[ArtifactSource] = None


class ImageArtifact(BaseModel):
    type: Literal["image"] = "image"
    schema_version: str = "1.0"
    title: Optional[str] = None
    url: str
    storage_path: Optional[str] = None
    alt: Optional[str] = None


class FileSuggestionItem(BaseModel):
    label: str
    action: str


class SuggestionsArtifact(BaseModel):
    type: Literal["suggestions"] = "suggestions"
    schema_version: str = "1.0"
    items: List[FileSuggestionItem] = Field(min_length=1, max_length=4)


class FeaturedCardArtifact(BaseModel):
    type: Literal["featured-card"] = "featured-card"
    schema_version: str = "1.0"
    title: str
    subtitle: Optional[str] = None
    url: Optional[str] = None
    description: str


class ComparisonAttribute(BaseModel):
    label: str
    value: str


class ComparisonItem(BaseModel):
    name: str
    url: Optional[str] = None
    attributes: List[ComparisonAttribute] = Field(min_length=1, max_length=8)


class ComparisonCardArtifact(BaseModel):
    type: Literal["comparison-card"] = "comparison-card"
    schema_version: str = "1.0"
    title: Optional[str] = None
    items: List[ComparisonItem] = Field(min_length=2, max_length=3)

    @model_validator(mode="after")
    def _check_matching_labels(self):
        label_sets = {tuple(attr.label for attr in item.attributes) for item in self.items}
        if len(label_sets) > 1:
            raise ValueError(
                "Semua item comparison-card harus punya label attributes "
                "yang sama persis & urutan sama supaya baris sejajar."
            )
        return self


class OptionsCardOption(BaseModel):
    title: str
    description: str
    bullets: List[str] = Field(min_length=2, max_length=8)


class OptionsCardArtifact(BaseModel):
    type: Literal["options-card"] = "options-card"
    schema_version: str = "1.0"
    title: str
    options: List[OptionsCardOption] = Field(min_length=2, max_length=8)


class RecipeIngredient(BaseModel):
    name: str
    amount: Optional[str] = None


class RecipeStep(BaseModel):
    title: str
    content: str


class RecipeArtifact(BaseModel):
    type: Literal["recipe"] = "recipe"
    schema_version: str = "1.0"
    title: str
    description: Optional[str] = None
    ingredients: List[RecipeIngredient] = Field(min_length=1)
    steps: List[RecipeStep] = Field(min_length=1)
    notes: Optional[str] = None


class ChartSeries(BaseModel):
    name: Optional[str] = None
    values: List[float]


class ChartArtifact(BaseModel):
    type: Literal["chart"] = "chart"
    schema_version: str = "1.0"
    title: Optional[str] = None
    chart_kind: Literal["line", "bar", "pie"] = "bar"
    categories: List[str] = Field(min_length=1)
    series: List[ChartSeries] = Field(min_length=1, max_length=6)

    @model_validator(mode="after")
    def _check_series_lengths(self):
        expected = len(self.categories)
        for series in self.series:
            if len(series.values) != expected:
                raise ValueError(
                    "Setiap series.values harus sepanjang jumlah categories."
                )
        if self.chart_kind == "pie" and len(self.series) != 1:
            raise ValueError(
                "chart_kind='pie' hanya boleh punya tepat 1 series "
                "(satu nilai per kategori jadi satu potongan pie)."
            )
        return self


class RecommendationItem(BaseModel):
    name: str
    subtitle: Optional[str] = None
    url: Optional[str] = None
    blurb: str


class RecommendationCarouselArtifact(BaseModel):
    type: Literal["recommendation-carousel"] = "recommendation-carousel"
    schema_version: str = "1.0"
    title: Optional[str] = None
    items: List[RecommendationItem] = Field(min_length=1, max_length=6)


class QuizOption(BaseModel):
    id: str
    text: str
    rationale: Optional[str] = None


class QuizQuestion(BaseModel):
    id: str
    prompt: str
    options: List[QuizOption] = Field(min_length=2, max_length=4)
    correct_option_id: str
    explanation: str
    hint: Optional[str] = None

    @model_validator(mode="after")
    def _check_options(self):
        option_ids = [option.id for option in self.options]
        if len(set(option_ids)) != len(option_ids):
            raise ValueError("options.id harus unik dalam satu question.")
        if self.correct_option_id not in option_ids:
            raise ValueError(
                "correct_option_id harus cocok salah satu id di options."
            )
        return self


class QuizArtifact(BaseModel):
    type: Literal["quiz"] = "quiz"
    schema_version: str = "1.0"
    title: str
    description: Optional[str] = None
    questions: List[QuizQuestion] = Field(min_length=1, max_length=10)


class KpiItem(BaseModel):
    label: str
    value: str
    change: Optional[str] = None
    trend: Optional[Literal["up", "down", "neutral"]] = None


class KpiCardArtifact(BaseModel):
    type: Literal["kpi-card"] = "kpi-card"
    schema_version: str = "1.0"
    title: Optional[str] = None
    items: List[KpiItem] = Field(min_length=1, max_length=4)


class ProgressItem(BaseModel):
    label: str
    value: float = Field(ge=0, le=100)
    caption: Optional[str] = None


class ProgressArtifact(BaseModel):
    type: Literal["progress"] = "progress"
    schema_version: str = "1.0"
    title: Optional[str] = None
    items: List[ProgressItem] = Field(min_length=1, max_length=6)


class StatusItem(BaseModel):
    label: str
    status: Literal["pending", "active", "completed", "failed"]
    detail: Optional[str] = None


class StatusArtifact(BaseModel):
    type: Literal["status"] = "status"
    schema_version: str = "1.0"
    title: Optional[str] = None
    items: List[StatusItem] = Field(min_length=1, max_length=8)


class AudioArtifact(BaseModel):
    """Audio hasil tool ``text_to_speech`` (15.2-e). Berkas ada di ``<files>/ai-generated/<percakapan>/<uuid>.wav``; UI mengambilnya dengan token sesi."""

    type: Literal["audio"] = "audio"
    schema_version: str = "1.0"
    title: Optional[str] = None
    storage_path: str = Field(max_length=200)
    mime_type: Literal["audio/wav"] = "audio/wav"
    text: Optional[str] = Field(default=None, max_length=5000)
    voice: Optional[str] = Field(default=None, max_length=32)
    duration_seconds: Optional[float] = Field(default=None, ge=0, le=3600)

    @field_validator("storage_path")
    @classmethod
    def _inside_ai_generated(cls, value: str) -> str:
        if re.fullmatch(r"ai-generated/[A-Za-z0-9_-]{1,64}/[A-Za-z0-9-]{1,64}\.wav", value) is None:
            raise ValueError("storage_path harus berkas .wav di dalam ai-generated/.")
        return value


class FileArtifact(BaseModel):
    """Berkas hasil tool ``write_file`` (7.8): salinan di ``<files>/ai-generated/<percakapan>/<uuid>.<ext>``; UI menampilkan kartu berkas dan membuka preview yang ada."""

    type: Literal["file"] = "file"
    schema_version: str = "1.0"
    title: Optional[str] = None
    name: str = Field(min_length=1, max_length=255)
    size: int = Field(ge=0)
    mime_type: Optional[str] = Field(default=None, max_length=100)
    storage_path: str = Field(max_length=200)

    @field_validator("storage_path")
    @classmethod
    def _inside_ai_generated(cls, value: str) -> str:
        if re.fullmatch(r"ai-generated/[A-Za-z0-9_-]{1,64}/[A-Za-z0-9-]{1,64}\.[A-Za-z0-9]{1,16}", value) is None:
            raise ValueError("storage_path harus berkas di dalam ai-generated/.")
        return value


class ParametricParam(BaseModel):
    name: str
    label: Optional[str] = None
    min: float
    max: float
    default: float
    step: float = 1.0

    @model_validator(mode="after")
    def _check_range(self):
        if self.min >= self.max:
            raise ValueError("params.min harus lebih kecil dari params.max.")
        if not (self.min <= self.default <= self.max):
            raise ValueError("params.default harus berada di antara min dan max.")
        if self.step <= 0:
            raise ValueError("params.step harus lebih besar dari 0.")
        return self


class ParametricSeries(BaseModel):
    name: str
    expression: str


class ParametricChartArtifact(BaseModel):
    """Kurva/chart dari 1+ formula matematika (series), direcompute di
    sisi klien (mathjs, lihat safe-math.ts) -- SEMUA series berbagi
    "params" (slider) yang SAMA, masing-masing series boleh referensi
    subset param manapun + "x" di expression-nya sendiri. Utk Scenario
    Comparison: deklarasikan param terpisah per skenario (mis.
    "growth_optimis"/"growth_pesimis") lalu tiap series pakai salah
    satunya -- user bisa tuning tiap skenario independen lewat slider
    masing-masing.

    chart_kind="line" (default): domain KONTINU lewat x_min/x_max, "x"
    disampling ~200 titik.
    chart_kind="bar"/"pie": domain DISKRIT lewat "categories", "x"
    dievaluasi sebagai indeks 0-based tiap kategori (kategori pertama
    x=0, kedua x=1, dst) -- cocok utk pola pertumbuhan majemuk per
    periode, mis. "initial*(1+growth)^x" utk proyeksi finansial.
    "pie" HANYA boleh 1 series (satu nilai per kategori jadi satu
    potongan pie, sama seperti ChartArtifact).
    """

    type: Literal["parametric-chart"] = "parametric-chart"
    schema_version: str = "1.0"
    title: Optional[str] = None
    chart_kind: Literal["line", "bar", "pie"] = "line"
    series: List[ParametricSeries] = Field(min_length=1, max_length=4)
    x_min: float = -10
    x_max: float = 10
    categories: Optional[List[str]] = None
    params: List[ParametricParam] = Field(default_factory=list, max_length=6)

    @model_validator(mode="after")
    def _check_shape(self):
        if self.chart_kind == "line":
            if self.categories:
                raise ValueError(
                    "chart_kind='line' tidak boleh punya categories -- pakai x_min/x_max."
                )
            if self.x_min >= self.x_max:
                raise ValueError("x_min harus lebih kecil dari x_max.")
        else:
            if not self.categories or len(self.categories) < 2:
                raise ValueError(
                    f"chart_kind='{self.chart_kind}' butuh categories minimal 2 item."
                )
            if len(self.categories) > 24:
                raise ValueError("categories maksimal 24 item.")
            if self.chart_kind == "pie" and len(self.series) != 1:
                raise ValueError(
                    "chart_kind='pie' hanya boleh punya tepat 1 series."
                )

        series_names = [s.name for s in self.series]
        if len(set(series_names)) != len(series_names):
            raise ValueError("series.name harus unik.")

        param_names = [p.name for p in self.params]
        if len(set(param_names)) != len(param_names):
            raise ValueError("params.name harus unik.")

        allowed_variables: Set[str] = set(param_names) | {"x"}
        for s in self.series:
            error = validate_expression(s.expression, allowed_variables)
            if error:
                raise ValueError(f'series "{s.name}".expression tidak valid: {error}')
        return self


ArtifactPayload = Union[
    CarouselArtifact,
    TableArtifact,
    ActionArtifact,
    RawArtifact,
    ImageArtifact,
    SuggestionsArtifact,
    FeaturedCardArtifact,
    ComparisonCardArtifact,
    OptionsCardArtifact,
    RecipeArtifact,
    ChartArtifact,
    RecommendationCarouselArtifact,
    QuizArtifact,
    KpiCardArtifact,
    ProgressArtifact,
    StatusArtifact,
    ParametricChartArtifact,
]


TERMINAL_ARTIFACT_TYPES = {
    # "action" tidak pernah muncul lewat tag teks (lihat prompt_builder.py
    # aturan #7 -- selalu lewat pending_operations/function-calling), tapi
    # tetap dimasukkan di sini demi konsistensi klasifikasi kalau jalurnya
    # berubah suatu saat.
    "action",
}


# ============================================================
# RESPONSE SEGMENTS (protokol v2, Phase 10)
# ============================================================
# Urutan semantik teks -> visual -> teks dipertahankan selama streaming, penyimpanan, reload, dan retry.
# Segmen ber-`status` "streaming" hanya ada di stream; yang dipersist selalu "complete" atau "fallback".

RESPONSE_PROTOCOL_VERSION = 2


class _SegmentBase(BaseModel):
    id: str = Field(min_length=1, max_length=32)
    status: Literal["streaming", "complete", "fallback"] = "complete"
    warnings: List[str] = Field(default_factory=list)


class MarkdownSegment(_SegmentBase):
    type: Literal["markdown"] = "markdown"
    text: str


class TableSegment(_SegmentBase):
    type: Literal["table"] = "table"
    artifact_index: Optional[int] = Field(default=None, ge=0)
    payload: TableArtifact


class DiagramSegment(_SegmentBase):
    type: Literal["diagram"] = "diagram"
    artifact_index: Optional[int] = Field(default=None, ge=0)
    payload: RawArtifact


class ChartSegment(_SegmentBase):
    type: Literal["chart"] = "chart"
    artifact_index: Optional[int] = Field(default=None, ge=0)
    payload: Union[ChartArtifact, ParametricChartArtifact]


class ArtifactRefSegment(_SegmentBase):
    """Artifact mandiri (carousel, dokumen, web-app, aksi, ...): hanya referensi ke `artifacts[artifact_index]`, tanpa konten ganda."""

    type: Literal["artifact_ref"] = "artifact_ref"
    artifact_type: str = Field(min_length=1, max_length=40)
    artifact_index: int = Field(ge=0)
    title: Optional[str] = None


class CitationSource(BaseModel):
    n: int = Field(ge=1)
    url: str
    domain: str = ""
    title: str = ""


class CitationGroupSegment(_SegmentBase):
    type: Literal["citation_group"] = "citation_group"
    sources: List[CitationSource] = Field(min_length=1)


ResponseSegment = Annotated[
    Union[MarkdownSegment, TableSegment, DiagramSegment, ChartSegment, ArtifactRefSegment, CitationGroupSegment],
    Field(discriminator="type"),
]
