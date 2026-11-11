# usage: waitmerge.sh PR...   (gh pr checks exits 1 on fail, 8 on pending)
for n in "$@"; do
  sleep 20
  while :; do s=$(gh pr checks $n 2>&1); echo "$s" | grep -qE "pending|no checks|graphql|could not" || break; sleep 30; done
  echo "== $n"; echo "$s" | cut -f1,2
  for i in $(seq 1 12); do m=$(gh pr view $n --json mergeable -q .mergeable); [ "$m" != UNKNOWN ] && break; sleep 5; done
  echo "$n $m"
  if ! echo "$s" | grep -qE "fail|cancel" && [ "$m" = MERGEABLE ]; then gh pr merge $n --merge && echo "$n merged $(gh pr view $n --json mergeCommit -q .mergeCommit.oid | cut -c1-8)"; else echo "$n NOT merged"; fi
done
