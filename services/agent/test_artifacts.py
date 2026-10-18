from artifacts import parse_artifacts
from schemas import ActionArtifact, TableArtifact


TABLE = (
    '<artifact type="table">'
    '{"title":"Nilai","columns":["Mata kuliah"],"rows":[["A"]]}'
    '</artifact>'
)
DIAGRAM = '<artifact type="diagram">flowchart TD\nA-->B</artifact>'
ACTION = (
    '<artifact type="action">'
    '{"operations":['
    '{"id":"op-1","kind":"create","resource":"personal_reminder","summary":"Buat reminder","payload":{}}'
    ']}'
    '</artifact>'
)


# Tidak ada artifact: teks dipertahankan setelah strip.
clean_message, artifacts = parse_artifacts("  pesan biasa  ")
assert artifacts == []
assert clean_message == "pesan biasa"

# Satu artifact non-terminal valid.
clean_message, artifacts = parse_artifacts(f"awal {TABLE} akhir")
assert len(artifacts) == 1
assert isinstance(artifacts[0], TableArtifact)
assert clean_message == "awal  akhir"

# Dua artifact non-terminal valid dipertahankan berurutan bersama teks biasa.
clean_message, artifacts = parse_artifacts(f"awal {TABLE} tengah {DIAGRAM} akhir")
assert len(artifacts) == 2
assert isinstance(artifacts[0], TableArtifact)
assert artifacts[1].type == "diagram"
assert clean_message == "awal  tengah  akhir"

# Terminal valid menjadi artifact terakhir dan membuang teks setelah tag.
clean_message, artifacts = parse_artifacts(f"awal {TABLE} tengah {ACTION} dibuang")
assert len(artifacts) == 2
assert isinstance(artifacts[0], TableArtifact)
assert isinstance(artifacts[1], ActionArtifact)
assert clean_message == "awal  tengah"

# Setelah terminal valid, tag dan teks berikutnya sama sekali tidak diproses.
clean_message, artifacts = parse_artifacts(f"awal {ACTION} {TABLE} dibuang")
assert len(artifacts) == 1
assert isinstance(artifacts[0], ActionArtifact)
assert clean_message == "awal"

# Tag invalid/tidak dikenal dilewati dan tidak menghalangi tag valid berikutnya.
unknown = '<artifact type="tidak-dikenal">{}</artifact>'
invalid_json = '<artifact type="table">{bukan-json}</artifact>'
clean_message, artifacts = parse_artifacts(
    f"awal {unknown} tengah {invalid_json} lanjut {TABLE} akhir"
)
assert len(artifacts) == 1
assert isinstance(artifacts[0], TableArtifact)
assert clean_message == "awal  tengah  lanjut  akhir"

print("OK — semua assert artifacts lolos")
