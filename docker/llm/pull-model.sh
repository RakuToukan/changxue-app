#!/bin/sh
# Unduh model sekali ke volume lalu buat alias `changxue` dengan num_thread dari env.
#   LLM_MODEL   model dasar, mis. qwen2.5:3b (WAJIB; ditentukan Fajar)
#   NUM_THREAD  kosong = bawaan Ollama; angka = PARAMETER num_thread (hipotesis H2)
set -eu
: "${LLM_MODEL:?LLM_MODEL wajib diisi}"
ALIAS=changxue

ollama serve >/tmp/ollama-init.log 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null || true' EXIT
until ollama list >/dev/null 2>&1; do sleep 1; done

ollama list | grep -q "^${LLM_MODEL}" || ollama pull "$LLM_MODEL"

{
  echo "FROM ${LLM_MODEL}"
  [ -n "${NUM_THREAD:-}" ] && echo "PARAMETER num_thread ${NUM_THREAD}"
} > /tmp/Modelfile
ollama create "$ALIAS" -f /tmp/Modelfile
echo "model siap: $ALIAS (num_thread=${NUM_THREAD:-default})"
