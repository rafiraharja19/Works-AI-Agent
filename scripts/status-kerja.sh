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

best_ref=""
declare -A ref_of ts_of
while read -r ref; do
  [ -z "$ref" ] && continue
  case "$ref" in */HEAD) continue ;; esac
  for f in $(git ls-tree --name-only "$ref" docs/status/ 2>/dev/null); do
    case "$f" in */README.md) continue ;; esac
    t=$(git log -1 --format=%ct "$ref" -- "$f" 2>/dev/null)
    [ -z "$t" ] && continue
    if [ -z "${ts_of[$f]}" ] || [ "$t" -gt "${ts_of[$f]}" ]; then
      ts_of[$f]=$t
      ref_of[$f]=$ref
    fi
  done
done < <(git for-each-ref --format='%(refname:short)' refs/heads refs/remotes/origin 2>/dev/null)

echo "-- Alur kerja belum selesai:"
n=0
for f in "${!ref_of[@]}"; do
  ref=${ref_of[$f]}
  body=$(git show "$ref:$f" 2>/dev/null)
  echo "$body" | grep -qiE '^- Status: *selesai' && continue
  n=$((n + 1))
  echo "--- $(basename "$f" .md) (dari $ref)"
  echo "$body" | head -14
done
[ "$n" -eq 0 ] && echo "  (tidak ada berkas docs/status yang aktif)"
echo "Lanjutkan alur: baca berkas status lengkap (git show <ref>:docs/status/<slug>.md), lalu bahan yang ditunjuknya. Aturan: CLAUDE.md bagian 'Kerja tahan putus'."
exit 0
