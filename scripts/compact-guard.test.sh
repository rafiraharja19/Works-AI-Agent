#!/bin/sh
# Uji compact-guard.sh di repo git sementara. Jalankan: bash scripts/compact-guard.test.sh
guard=$(cd "$(dirname "$0")" && pwd)/compact-guard.sh
tmp=$(mktemp -d) || exit 1
trap 'rm -rf "$tmp"' EXIT
cd "$tmp" && git init -q . || exit 1

fail() { echo "GAGAL: $1"; exit 1; }
run() { printf '%s' "$1" | sh "$guard"; }
json='{"session_id":"uji-palsu-1","hook_event_name":"SessionStart","source":"compact"}'

out=$(run "$json") || fail "compact ke-1 harus keluar 0"
[ -z "$out" ] || fail "compact ke-1 harus diam: $out"

out=$(run "$json") || fail "compact ke-2 harus keluar 0"
case $out in *'"hookEventName":"SessionStart"'*'"additionalContext":"Sesi ini sudah 2 kali compact'*) ;; *) fail "compact ke-2: $out" ;; esac
if command -v node >/dev/null; then
  printf '%s' "$out" | node -e 'JSON.parse(require("fs").readFileSync(0,"utf8"))' || fail "keluaran bukan JSON valid"
fi

out=$(run "$json")
case $out in *'sudah 3 kali compact'*) ;; *) fail "compact ke-3: $out" ;; esac

out=$(run '{"session_id":"uji-palsu-2"}')
[ -z "$out" ] || fail "sesi lain harus mulai dari 0: $out"

for bad in '' 'bukan json' '{"session_id":"../../x"}'; do
  out=$(run "$bad") || fail "masukan rusak harus keluar 0: $bad"
  [ -z "$out" ] || fail "masukan rusak harus diam: $bad"
done

[ -z "$(git status --porcelain)" ] || fail "penghitung tidak boleh terlihat git"

mkdir "$tmp/bukan-repo" && cd "$tmp/bukan-repo" || exit 1
out=$(printf '%s' "$json" | GIT_DIR="$tmp/tidak-ada" sh "$guard") || fail "tanpa repo harus keluar 0"
[ -z "$out" ] || fail "tanpa repo harus diam: $out"

echo "LULUS"
