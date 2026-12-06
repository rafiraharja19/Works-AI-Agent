#!/usr/bin/env bash
# Papan kerja Works: menampilkan alur kerja aktif dari docs/status/*.md di SEMUA branch.
# Hanya membaca; tidak pernah gagal (selalu exit 0) agar aman dipanggil hook SessionStart.

git remote get-url origin 2>/dev/null | grep -qi 'Works-AI-Agent' || exit 0

echo "== Papan kerja Works =="
echo "Branch ini: $(git branch --show-current 2>/dev/null) @ $(git rev-parse --short HEAD 2>/dev/null)"
dirty=$(git status --short 2>/dev/null | head -8)
if [ -n "$dirty" ]; then
  echo "PERINGATAN: ada perubahan belum di-commit di checkout ini:"
  echo "$dirty"
fi
echo "-- Worktree:"
git worktree list 2>/dev/null | sed 's/^/  /'

# Satu panggilan git untuk semua branch: commit terbaru yang menyentuh tiap berkas status.
declare -A sha_of
cur=""
while read -r line; do
  case "$line" in
    "C "*) cur=${line#C } ;;
    docs/status/*.md)
      case "$line" in docs/status/README.md) continue ;; esac
      [ -z "${sha_of[$line]}" ] && sha_of[$line]=$cur
      ;;
  esac
done < <(git log --all --diff-filter=AMR --name-only --format='C %H' -- docs/status/ 2>/dev/null)

echo "-- Alur kerja belum selesai:"
n=0
for f in "${!sha_of[@]}"; do
  sha=${sha_of[$f]}
  body=$(git show "$sha:$f" 2>/dev/null)
  [ -z "$body" ] && continue
  echo "$body" | grep -qiE '^- Status: *selesai' && continue
  n=$((n + 1))
  ref=$(git name-rev --name-only --refs='refs/heads/*' --refs='refs/remotes/origin/*' "$sha" 2>/dev/null)
  echo "--- $(basename "$f" .md) (dari ${ref:-$sha})"
  echo "$body" | head -14
done
[ "$n" -eq 0 ] && echo "  (tidak ada berkas docs/status yang aktif)"
echo "Lanjutkan alur: baca berkas status lengkap (git show <ref>:docs/status/<slug>.md), lalu bahan yang ditunjuknya. Aturan: AGENTS.md & docs/contracts/git-ci-release.md."
exit 0
