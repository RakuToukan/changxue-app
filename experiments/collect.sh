#!/usr/bin/env bash
# Baca cgroup v2 tiap INTERVAL detik dari dalam pod. Satu CSV per pod.
#   ./collect.sh <skenario> <run> <namespace> <pod-selector-label> [durasi-detik]
#   contoh: ./collect.sh S1 1 changxue app=api 600
# Hasil: results/<skenario>-<run>-<pod>.cgroup.csv, <skenario>-<run>.pods.csv, <skenario>-<run>.hpa.log
# Tanpa kubectl (mis. docker compose): CGROUP_CMD="docker exec <ctr>" ./collect.sh S1 1 - - 600
set -u
SCEN=${1:?skenario}; RUN=${2:?run}; NS=${3:?namespace}; SEL=${4:?selector}; DUR=${5:-600}
INTERVAL=${INTERVAL:-5}
OUT="$(dirname "$0")/results"; mkdir -p "$OUT"

exec_in() { # $1=pod  $2..=perintah
  local pod=$1; shift
  if [ -n "${CGROUP_CMD:-}" ]; then $CGROUP_CMD sh -c "$*"; else kubectl exec -n "$NS" "$pod" -- sh -c "$*"; fi
}

# Satu pembacaan = satu baris CSV. cpu.max "max 100000" → quota kosong.
READ='
f=/sys/fs/cgroup
get() { awk -v k="$1" "\$1==k{print \$2}" "$2"; }
q=$(cut -d" " -f1 $f/cpu.max); p=$(cut -d" " -f2 $f/cpu.max)
echo "$(get usage_usec $f/cpu.stat),$(get nr_periods $f/cpu.stat),$(get nr_throttled $f/cpu.stat),$(get throttled_usec $f/cpu.stat),$q,$p,$(cat $f/memory.current),$(cat $f/memory.peak 2>/dev/null),$(cat $f/memory.max),$(get oom_kill $f/memory.events),$(get high $f/memory.events),$(get max $f/memory.events)"
'
HEADER="ts,usage_usec,nr_periods,nr_throttled,throttled_usec,cpu_quota,cpu_period,memory_current,memory_peak,memory_max,oom_kill,events_high,events_max"

if [ -n "${CGROUP_CMD:-}" ]; then PODS="local"; else PODS=$(kubectl get pods -n "$NS" -l "$SEL" -o name | sed 's#pod/##'); fi
[ -z "$PODS" ] && { echo "tidak ada pod untuk $SEL" >&2; exit 1; }

for p in $PODS; do echo "$HEADER" > "$OUT/$SCEN-$RUN-$p.cgroup.csv"; done
echo "ts,pod,restart_count,last_terminated_reason,qos_class,phase" > "$OUT/$SCEN-$RUN.pods.csv"
if [ -z "${CGROUP_CMD:-}" ]; then kubectl get hpa -n "$NS" -w --no-headers > "$OUT/$SCEN-$RUN.hpa.log" 2>&1 & HPA=$!; fi
trap '[ -n "${HPA:-}" ] && kill $HPA 2>/dev/null' EXIT

END=$(( $(date +%s) + DUR ))
while [ "$(date +%s)" -lt "$END" ]; do
  TS=$(date +%s)
  for p in $PODS; do
    L=$(exec_in "$p" "$READ" 2>/dev/null | tail -1) && [ -n "$L" ] && echo "$TS,$L" >> "$OUT/$SCEN-$RUN-$p.cgroup.csv"
  done
  if [ -z "${CGROUP_CMD:-}" ]; then
    kubectl get pods -n "$NS" -l "$SEL" -o json | python3 -c '
import json,sys,time
for p in json.load(sys.stdin)["items"]:
    cs=(p["status"].get("containerStatuses") or [{}])[0]
    term=(cs.get("lastState",{}).get("terminated") or {}).get("reason","")
    print(",".join(map(str,[int(time.time()),p["metadata"]["name"],cs.get("restartCount",0),term,p["status"].get("qosClass",""),p["status"].get("phase","")])))
' >> "$OUT/$SCEN-$RUN.pods.csv"
  fi
  sleep "$INTERVAL"
done

# Bukti statis untuk tabel "manifest → file cgroup" (sekali per run).
for p in $PODS; do
  { echo "# $p"; exec_in "$p" 'for f in cpu.max cpu.weight memory.max memory.high memory.min; do printf "%s: " $f; cat /sys/fs/cgroup/$f; done; echo "pid1: $(cat /proc/1/comm)"' 2>&1; } >> "$OUT/$SCEN-$RUN.cgroup-static.txt"
done
[ -z "${CGROUP_CMD:-}" ] && kubectl get events -n "$NS" --sort-by=.lastTimestamp > "$OUT/$SCEN-$RUN.events.txt" 2>&1
echo "selesai: $OUT/$SCEN-$RUN-*"
