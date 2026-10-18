from stream_filter import ArtifactStreamFilter


def collect(chunks: list[str]) -> str:
    stream_filter = ArtifactStreamFilter()
    visible = [stream_filter.feed(chunk) for chunk in chunks]
    visible.append(stream_filter.flush())
    return "".join(visible)


# Tag utuh dalam satu chunk tidak pernah muncul sebagai token visible.
visible = collect(['halo <artifact type="table">{...}</artifact> dunia'])
assert visible == "halo  dunia", visible

# Tag terbelah di tengah kata <artifact.
visible = collect(["awal <arti", 'fact type="table">{...}</artifact> akhir'])
assert visible == "awal  akhir", visible
assert "artifact" not in visible and "{...}" not in visible, visible

# Tag terbelah tepat setelah > pembuka.
visible = collect(['awal <artifact type="table">', "{...}</artifact> akhir"])
assert visible == "awal  akhir", visible
assert "artifact" not in visible and "{...}" not in visible, visible

# Tag penutup terbelah di tengah </artifact>.
visible = collect(['awal <artifact type="table">{...}</art', "ifact> akhir"])
assert visible == "awal  akhir", visible
assert "artifact" not in visible and "{...}" not in visible, visible

# Dua artifact berurutan tetap ditahan, sementara teks biasa tetap tampil.
visible = collect([
    'sebelum <artifact type="table">{1}</artifact> tengah ',
    '<artifact type="table">{2}</artifact> sesudah',
])
assert visible == "sebelum  tengah  sesudah", visible

# Prefix yang bukan artifact tidak boleh hilang.
visible = collect(["lihat <a", "> ini"])
assert visible == "lihat <a> ini", visible

# Pada stream normal, flush mengembalikan prefix parsial yang belum aman tadi.
stream_filter = ArtifactStreamFilter()
assert stream_filter.feed("sisa <art") == "sisa "
assert stream_filter.flush() == "<art"

# Saat stream berakhir di dalam artifact, konten rusak harus dibuang.
stream_filter = ArtifactStreamFilter()
assert stream_filter.feed('awal <artifact type="table">{"rusak": true}') == "awal "
assert stream_filter.in_tag is True
assert stream_filter.flush() == ""

print("OK — semua assert stream_filter lolos")
# Tag terminal menghentikan tampilan bahkan untuk teks yang satu chunk dengannya.
terminal_filter = ArtifactStreamFilter(terminal_types={"action"})
visible = terminal_filter.feed(
    'awal <artifact type="action">{}</artifact> sesudah'
)
assert visible == "awal ", visible
assert terminal_filter.halted is True

# Input baru dan flush sesudah halt tidak pernah bocor.
assert terminal_filter.feed(" tidak ditampilkan") == ""
assert terminal_filter.flush() == ""

# Tag non-terminal tetap melanjutkan stream normal dan mencatat tipenya.
non_terminal_filter = ArtifactStreamFilter(terminal_types={"action"})
visible = non_terminal_filter.feed(
    'awal <artifact type="table">{}</artifact> sesudah'
)
assert visible == "awal  sesudah", visible
assert non_terminal_filter.halted is False
assert non_terminal_filter.last_closed_type == "table"

print("OK — semua assert terminal stream_filter lolos")
