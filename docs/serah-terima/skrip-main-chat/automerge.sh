#!/bin/bash
# Poll PRs; merge any OPEN+MERGEABLE+all checks pass. Exit on conflict/fail or when list empty.
cd "${WORKS_REPO:-$(git rev-parse --show-toplevel)}"
PRS="$*"
while [ -n "$(echo $PRS | tr -d ' ')" ]; do
  LEFT=""
  for n in $PRS; do
    st=$(gh pr view $n --json state,mergeable -q '.state+" "+.mergeable' 2>/dev/null)
    case "$st" in
      MERGED*) echo "$n sudah MERGED"; continue;;
      CLOSED*) echo "$n CLOSED"; continue;;
      *CONFLICTING) echo "KONFLIK $n"; exit 2;;
    esac
    c=$(gh pr checks $n 2>&1)
    # sejak CI-1: bila ada job ci-ok, hanya itu sinyalnya (skipped bukan gagal)
    if echo "$c" | grep -q $'^ci-ok\t'; then c=$(echo "$c" | grep $'^ci-ok\t'); fi
    if echo "$c" | grep -qE $'\t(fail|cancel)'; then
      # sekali rerun per PR (tes goyah); gagal kedua = berhenti
      if echo " $RERUN " | grep -q " $n "; then echo "GAGAL lagi $n"; echo "$c"; exit 3; fi
      run=$(echo "$c" | grep -E $'\t(fail|cancel)' | head -1 | grep -oE 'runs/[0-9]+' | cut -d/ -f2)
      if gh run rerun $run --failed >/dev/null 2>&1; then echo "rerun $n run $run $(date +%T)"; RERUN="$RERUN $n"; fi
      LEFT="$LEFT $n"; continue
    fi
    # merge hanya bila ci-ok pass, atau PR tanpa cek sama sekali (PR dokumen).
    # Dulu "tanpa pending": PR 586 ter-merge merah saat job ci-ok belum terdaftar.
    ok=""; echo "$c" | grep -qE $'^ci-ok\tpass' && ok=1
    # "no checks reported" juga muncul sesaat setelah push sebelum run terdaftar (PR 656 ter-merge merah):
    # terima hanya bila semua berkas cocok paths-ignore ci.yml (docs/**, *.md di akar).
    if echo "$c" | grep -q "no checks reported"; then
      files=$(gh pr diff $n --name-only 2>/dev/null)
      [ -n "$files" ] && ! echo "$files" | grep -qvE '^(docs/.*|[^/]+\.md)$' && ok=1
    fi
    if echo "$st" | grep -q MERGEABLE && [ -n "$ok" ]; then
      if gh pr merge $n --merge; then echo "MERGED $n $(date +%T)"; sleep 15; continue; else echo "merge gagal $n"; fi
    fi
    LEFT="$LEFT $n"
  done
  PRS="$LEFT"
  [ -n "$(echo $PRS | tr -d ' ')" ] && sleep 120
done
echo SELESAI
