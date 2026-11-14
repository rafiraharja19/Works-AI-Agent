left="$*"
for i in $(seq 1 160); do
  rest=""
  for n in $left; do
    s=$(gh pr view $n --json state,mergeStateStatus,statusCheckRollup --jq '.state+" "+.mergeStateStatus+" "+([.statusCheckRollup[]|(.conclusion // .status)]|join(","))')
    case "$s" in
      MERGED*) echo "$n sudah MERGED";;
      *FAILURE*|*CANCELLED*|*DIRTY*) echo "$n GAGAL $s";;
      "OPEN CLEAN SUCCESS,SUCCESS") gh pr merge $n --merge >/dev/null && echo "$n MERGED $(gh pr view $n --json mergeCommit --jq .mergeCommit.oid[0:8])";;
      *) rest="$rest $n";;
    esac
  done
  left="$rest"; [ -z "${left// }" ] && exit 0
  sleep 15
done
echo "BELUM:$left"
