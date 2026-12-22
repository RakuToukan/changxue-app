# Satu pintu untuk Docker dan Kubernetes. Jalankan dari root repo dengan make (Git Bash/WSL di Windows).
TAG       ?= dev
OVERLAY   ?= demo
# Alamat API yang ditanam ke build web. Untuk demo LAN: WEB_API_URL=http://<ip-laptop>/api
WEB_API_URL ?= http://localhost/api
CLUSTER   ?= changxue
SERVICES  := api web nlp-service llm-service
NS        := changxue
OVERLAYS  := demo s1 s2 s2-nt2 s3-1x4 s3-2x2

# Versi dipin supaya cluster bisa dibuat ulang sama persis. Ganti di sini bila perlu (cek kompatibilitas dengan versi kind).
KIND_NODE_IMAGE    ?= kindest/node:v1.31.0
INGRESS_NGINX_URL  ?= https://raw.githubusercontent.com/kubernetes/ingress-nginx/controller-v1.11.3/deploy/static/provider/kind/deploy.yaml
METRICS_SERVER_URL ?= https://github.com/kubernetes-sigs/metrics-server/releases/download/v0.7.2/components.yaml
# Opsional: pin versi dasar image (kosong = pakai bawaan Dockerfile)
YTDLP_VERSION      ?= latest
OLLAMA_VERSION     ?= latest

.PHONY: cluster cluster-down build load secrets deploy undeploy wait status monitoring groq-key compose-up compose-down sizes cgroup-check lint

## cgroup v2? (harus cgroup2fs agar data eksperimen Rakha sah). Gagal bila bukan cgroup v2.
cgroup-check:
	@t=$$(MSYS2_ARG_CONV_EXCL='*' MSYS_NO_PATHCONV=1 docker run --rm alpine stat -fc %t /sys/fs/cgroup); echo "cgroup magic: $$t (63677270 = cgroup2fs)"; \
	  [ "$$t" = "63677270" ] || { echo "ERROR: bukan cgroup v2 (Docker Desktop/WSL2 perlu diperbarui)" >&2; exit 1; }

## Cluster kind 3 node + ingress-nginx + metrics-server
cluster: cgroup-check
	kind create cluster --name $(CLUSTER) --image $(KIND_NODE_IMAGE) --config k8s/cluster/kind-config.yaml
	kubectl apply -f $(INGRESS_NGINX_URL)
	kubectl apply -f $(METRICS_SERVER_URL)
	kubectl -n kube-system patch deploy metrics-server --type=json \
	  -p='[{"op":"add","path":"/spec/template/spec/containers/0/args/-","value":"--kubelet-insecure-tls"}]'
	kubectl wait -n ingress-nginx --for=condition=ready pod -l app.kubernetes.io/component=controller --timeout=180s
	kubectl -n kube-system rollout status deploy/metrics-server --timeout=180s
	kubectl get nodes

cluster-down:
	kind delete cluster --name $(CLUSTER)

## Bangun semua image (konteks = root repo)
build:
	docker build -f docker/api.Dockerfile         --build-arg VERSION=$(TAG) --build-arg YTDLP_VERSION=$(YTDLP_VERSION) -t changxue/api:$(TAG) .
	docker build -f docker/web.Dockerfile         --build-arg VERSION=$(TAG) --build-arg API_URL=$(WEB_API_URL) -t changxue/web:$(TAG) .
	docker build -f docker/nlp-service.Dockerfile --build-arg VERSION=$(TAG) -t changxue/nlp-service:$(TAG) .
	docker build -f docker/llm-service.Dockerfile --build-arg VERSION=$(TAG) --build-arg OLLAMA_VERSION=$(OLLAMA_VERSION) -t changxue/llm-service:$(TAG) .

## Masukkan image lokal ke node kind (tanpa registry)
# llm-service hanya ke node tempat ia dipin (nodeSelector di k8s/base/llm-service).
LLM_NODE  ?= $(CLUSTER)-worker
load:
	for s in $(filter-out llm-service,$(SERVICES)); do kind load docker-image changxue/$$s:$(TAG) --name $(CLUSTER); done
	$(if $(filter llm-service,$(SERVICES)),kind load docker-image changxue/llm-service:$(TAG) --name $(CLUSTER) --nodes $(LLM_NODE))

secrets:
	./k8s/create-secrets.sh docker/.env

## OVERLAY: demo | s1 | s2 | s2-nt2 | s3-1x4 | s3-2x2
deploy: secrets
	kubectl apply -k k8s/overlays/$(OVERLAY)
	kubectl -n $(NS) get pods,svc,deploy,hpa

## Tunggu semua workload Ready (llm-service bisa lama saat model pertama kali diunduh)
wait:
	kubectl -n $(NS) rollout status statefulset/mongodb --timeout=300s
	kubectl -n $(NS) rollout status statefulset/redis --timeout=300s
	@# overlay demo (Groq) tidak memasang llm-service
	if kubectl -n $(NS) get deploy/llm-service >/dev/null 2>&1; then kubectl -n $(NS) rollout status deploy/llm-service --timeout=900s; fi
	kubectl -n $(NS) rollout status deploy/nlp-service --timeout=300s
	kubectl -n $(NS) rollout status deploy/api --timeout=300s
	kubectl -n $(NS) rollout status deploy/web --timeout=300s
	kubectl -n $(NS) get pods,hpa

## Kunci Groq untuk overlay demo: diminta tersembunyi di terminal, tidak perlu docker/.env
groq-key:
	powershell -NoProfile -ExecutionPolicy Bypass -File k8s/set-groq-key.ps1

## Prometheus + Grafana saja (overlay demo sudah menyertakannya). Grafana: http://localhost/grafana/
monitoring: secrets
	kubectl apply -k k8s/monitoring
	kubectl -n $(NS) rollout status deploy/prometheus --timeout=180s
	kubectl -n $(NS) rollout status deploy/grafana --timeout=180s

undeploy:
	kubectl delete -k k8s/overlays/$(OVERLAY) --ignore-not-found

status:
	kubectl get pods,svc,deploy,hpa -n $(NS)

## Validasi manifest tanpa cluster: semua overlay harus ter-build (kubeconform dipakai bila terpasang)
lint:
	@for o in $(OVERLAYS); do \
	  echo "== overlay $$o"; \
	  kubectl kustomize k8s/overlays/$$o > /tmp/changxue-$$o.yaml || exit 1; \
	  if command -v kubeconform >/dev/null 2>&1; then kubeconform -strict -ignore-missing-schemas -summary /tmp/changxue-$$o.yaml || exit 1; fi; \
	done

compose-up:
	cd docker && docker compose up --build

compose-down:
	cd docker && docker compose down

## Ukuran image → docs/image-sizes.md (tempel hasilnya)
sizes:
	@echo '| Image | Tag | Ukuran |'
	@echo '| --- | --- | --- |'
	@docker images --format '| {{.Repository}} | {{.Tag}} | {{.Size}} |' | grep '^| changxue/' | sort
