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
# Cek bloat memori proyek Works & bot Orca (batas keras: 1 file / <=15 baris / <=2048 B).
mem_warn=""
works_mem="$HOME/.claude/projects/D--VSCode-Works-AI-Agent/memory"
if [ -d "$works_mem" ]; then
  cnt=$(find "$works_mem" -maxdepth 1 -type f 2>/dev/null | wc -l | tr -d ' ')
  [ "$cnt" -gt 1 ] && mem_warn="$mem_warn works-claude(${cnt} file>1)"
  if [ -f "$works_mem/MEMORY.md" ]; then
    ln=$(wc -l < "$works_mem/MEMORY.md" | tr -d ' ')
    sz=$(wc -c < "$works_mem/MEMORY.md" | tr -d ' ')
    { [ "$ln" -gt 15 ] || [ "$sz" -gt 2048 ]; } && mem_warn="$mem_warn works-claude/MEMORY.md(${ln}L/${sz}B)"
  fi
fi
for bot in "$HOME/.orca/bots"/works-*; do
  [ -d "$bot" ] || continue
  bname=$(basename "$bot")
  if [ -f "$bot/MEMORY.md" ]; then
    ln=$(wc -l < "$bot/MEMORY.md" | tr -d ' ')
    sz=$(wc -c < "$bot/MEMORY.md" | tr -d ' ')
    { [ "$ln" -gt 15 ] || [ "$sz" -gt 2048 ]; } && mem_warn="$mem_warn ${bname}/MEMORY.md(${ln}L/${sz}B)"
  fi
  if [ -d "$bot/memory" ]; then
    scnt=$(find "$bot/memory" -maxdepth 1 -type f -name '*.md' 2>/dev/null | wc -l | tr -d ' ')
    [ "$scnt" -gt 0 ] && mem_warn="$mem_warn ${bname}/memory(${scnt} subfile)"
  fi
done
[ -n "$mem_warn" ] && echo "PERINGATAN MEMORI BENGKAK:$mem_warn (pangkas atau pindahkan ke docs/contracts/)"
echo "-- Worktree:"
git worktree list 2>/dev/null | sed 's/^/  /'

# Pindai hanya HEAD/main dan ref yang BELUM di-merge ke main (cegah status hantu dari ratusan branch lama).
base_ref="HEAD"
git rev-parse --verify origin/main >/dev/null 2>&1 && base_ref="origin/main"
mapfile -t active_refs < <(git for-each-ref --no-merged "$base_ref" --format='%(refname)' refs/heads refs/remotes/origin 2>/dev/null)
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
done < <(git log HEAD "${active_refs[@]}" --diff-filter=AMR --name-only --format='C %H' -- docs/status/ 2>/dev/null)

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
