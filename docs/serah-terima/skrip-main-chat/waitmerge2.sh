# usage: waitmerge2.sh PR  -- seperti waitmerge.sh, tapi bila gagal: rerun job gagal sekali, lalu tunggu lagi
W="$(dirname "$0")/waitmerge.sh"
n=$1
out=$(bash "$W" $n); echo "$out"
if echo "$out" | grep -q "NOT merged"; then
  run=$(gh pr checks $n --json link -q '.[].link' | grep -oE 'runs/[0-9]+' | head -1 | cut -d/ -f2)
  while [ "$(gh run view $run --json status -q .status)" != completed ]; do sleep 30; done
  gh run rerun $run --failed && echo "rerun $run"
  bash "$W" $n
fi
