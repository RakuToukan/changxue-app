#!/usr/bin/env bash
# Buat Secret dari docker/.env (tidak di-commit). Tidak ada nilai rahasia di manifest atau image.
set -euo pipefail
ENV_FILE="${1:-docker/.env}"
[ -f "$ENV_FILE" ] || { echo "$ENV_FILE tidak ada: salin dari docker/.env.example" >&2; exit 1; }
set -a; . "$ENV_FILE"; set +a
: "${MONGO_USER:?}" "${MONGO_PASSWORD:?}" "${JWT_SECRET:?}"

kubectl create namespace changxue --dry-run=client -o yaml | kubectl apply -f -
kubectl -n changxue create secret generic mongodb-secret \
  --from-literal=MONGO_INITDB_ROOT_USERNAME="$MONGO_USER" \
  --from-literal=MONGO_INITDB_ROOT_PASSWORD="$MONGO_PASSWORD" \
  --dry-run=client -o yaml | kubectl apply -f -
kubectl -n changxue create secret generic api-secret \
  --from-literal=JWT_SECRET="$JWT_SECRET" \
  --from-literal=MONGO_URI="mongodb://${MONGO_USER}:${MONGO_PASSWORD}@mongodb:27017/changxue?authSource=admin" \
  --dry-run=client -o yaml | kubectl apply -f -
# Grafana: GRAFANA_ADMIN_PASSWORD di docker/.env (opsional, bawaan admin seperti di mlops/docker-compose.yml)
kubectl -n changxue create secret generic grafana-secret \
  --from-literal=GF_SECURITY_ADMIN_PASSWORD="${GRAFANA_ADMIN_PASSWORD:-admin}" \
  --dry-run=client -o yaml | kubectl apply -f -
echo "secret mongodb-secret, api-secret, grafana-secret siap di namespace changxue"
