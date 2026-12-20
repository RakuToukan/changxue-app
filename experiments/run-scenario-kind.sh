#!/usr/bin/env bash
# Satu skenario eksperimen ringkas di kind + llm-service sebagai kontainer Docker di jaringan `kind`.
# (Alasan: image llm-service 8,58 GB terlalu besar untuk dimuat ke node kind pada disk terbatas; mekanisme cgroup v2 sama.)
#   ./run-scenario-kind.sh <nama> <overlay> <llm-cpus> <llm-mem> <llm-mem-request> <cpu-shares> [num_thread] [durasi] [vus]
#   contoh: ./run-scenario-kind.sh S1 s1 1 3g 2g 512
#           ./run-scenario-kind.sh S2-nt2 s2-nt2 2 4g 3g 1024 2
set -euo pipefail
NAME=$1; OVERLAY=$2; CPUS=$3; MEM=$4; MEMREQ=$5; SHARES=$6; NT=${7:-}; DUR=${8:-3m}; VUS=${9:-5}
RUN=${RUN:-1}
export MSYS_NO_PATHCONV=1
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$HERE/.."; OUT="$HERE/results"; mkdir -p "$OUT"
# kubectl dan k6 adalah program Windows: butuh jalur C:/... (Git Bash: pwd -W)
W() { (cd "$1" && pwd -W 2>/dev/null || pwd); }
ROOT_W="$(W "$ROOT")"; OUT_W="$(W "$OUT")"; HERE_W="$(W "$HERE")"
LLM=llm-service-ext
# collect.sh memanggil python3; di Windows hanya ada `python`.
SHIM="$(mktemp -d)"; printf '#!/bin/sh\nexec python "$@"\n' > "$SHIM/python3"; chmod +x "$SHIM/python3"; export PATH="$SHIM:$PATH"

echo "== $NAME: overlay=$OVERLAY llm cpus=$CPUS mem=$MEM nt=${NT:-default} =="
kubectl apply -k "$ROOT_W/k8s/overlays/$OVERLAY" >/dev/null
kubectl -n changxue delete deploy/llm-service svc/llm-service pvc/llm-models --ignore-not-found --wait=false >/dev/null
kubectl -n changxue scale deploy/web --replicas=0 >/dev/null
kubectl -n changxue patch configmap nlp-service-config --type=merge -p '{"data":{"OLLAMA_URL":"http://llm-service-ext:11434"}}' >/dev/null
kubectl -n changxue rollout restart deploy/nlp-service >/dev/null

docker rm -f $LLM >/dev/null 2>&1 || true
docker run -d --name $LLM --network kind --cpus="$CPUS" --memory="$MEM" --memory-reservation="$MEMREQ" --cpu-shares="$SHARES" \
  -e LLM_MODEL=qwen3:4b-instruct-2507-q4_K_M -e NUM_THREAD="$NT" -v changxue-llm-models:/models \
  --entrypoint sh changxue/llm-service:dev -c "pull-model.sh && exec ollama serve" >/dev/null
until docker exec $LLM ollama list 2>/dev/null | grep -q changxue; do sleep 3; done
START=$(date +%s)
docker exec $LLM ollama run changxue "hi" --keepalive 30m >/dev/null 2>&1
echo "muat model dingin: $(( $(date +%s) - START )) detik" | tee "$OUT/$NAME-$RUN.coldstart.txt"
kubectl -n changxue rollout status deploy/nlp-service --timeout=300s
kubectl -n changxue rollout status deploy/api --timeout=120s
sleep 5

TOTAL=$(( $(echo "$DUR" | sed 's/m//') * 60 + 60 ))
# bukti statis + pembacaan berkala cgroup untuk: llm (docker exec), nlp-service, api (kubectl exec)
CGROUP_CMD="docker exec $LLM" INTERVAL=5 bash "$HERE/collect.sh" "$NAME-llm" $RUN - - $TOTAL >/dev/null 2>&1 &
C1=$!
bash "$HERE/collect.sh" "$NAME-nlp" $RUN changxue app.kubernetes.io/name=nlp-service $TOTAL >/dev/null 2>&1 &
C2=$!
bash "$HERE/collect.sh" "$NAME-api" $RUN changxue app.kubernetes.io/name=api $TOTAL >/dev/null 2>&1 &
C3=$!
sleep 10
k6 run -e API_URL=http://127.0.0.1/api -e VUS="$VUS" -e DURATION="$DUR" --out json="$OUT_W/$NAME-$RUN.json" "$HERE_W/k6/translate-guest.js" 2>&1 | tee "$OUT/$NAME-$RUN.k6.txt" | tail -25 || true   # k6 keluar ≠ 0 bila ambang p95 terlampaui: itu hasil, bukan galat
wait $C1 $C2 $C3 || true
kubectl -n changxue get pods -o wide > "$OUT/$NAME-$RUN.pods.txt"
kubectl -n changxue get hpa > "$OUT/$NAME-$RUN.hpa.txt" 2>&1 || true
docker inspect -f 'oom_killed={{.State.OOMKilled}} restarts={{.RestartCount}}' $LLM > "$OUT/$NAME-$RUN.llm-inspect.txt"
echo "selesai $NAME"
