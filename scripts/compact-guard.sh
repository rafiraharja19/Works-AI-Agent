#!/bin/sh
# Hook SessionStart (matcher compact): menghitung compact per sesi; dari compact ke-2 menyuruh sesi worktree berhenti.
# Tidak pernah gagal keras: galat apa pun = keluar 0 tanpa keluaran.
exec 2>/dev/null

# Disaring ke [A-Za-z0-9_-] karena dipakai sebagai nama berkas.
id=$(tr -d '\r\n' | sed -n 's/.*"session_id"[[:space:]]*:[[:space:]]*"\([A-Za-z0-9_-]*\)".*/\1/p')
[ -n "$id" ] || exit 0

# Di dalam git-common-dir: tidak pernah tercatat git.
common=$(git rev-parse --git-common-dir) || exit 0
dir=$common/works-compact
mkdir -p "$dir" || exit 0

n=$(cat "$dir/$id")
case $n in '' | *[!0-9]*) n=0 ;; esac
n=$((n + 1))
echo "$n" >"$dir/$id" || exit 0
[ "$n" -ge 2 ] || exit 0

printf '{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"Sesi ini sudah %s kali compact. Bila ini sesi worktree: tulis status ke docs/status/<slug>.md, commit + push, lalu berhenti dan minta main chat memecah sisa pekerjaan. Main chat (bukan sesi worktree) boleh mengabaikan pesan ini."}}\n' "$n"
exit 0
