# Satu pintu untuk Docker dan Kubernetes. Jalankan dari root repo dengan make (Git Bash/WSL di Windows).
TAG       ?= dev
OVERLAY   ?= demo
# Alamat API yang ditanam ke build web. Untuk demo LAN: WEB_API_URL=http://<ip-laptop>/api
WEB_API_URL ?= http://localhost/api
CLUSTER   ?= changxue
SERVICES  := api web nlp-service llm-service
NS        := changxue

.PHONY: cluster cluster-down build load secrets deploy undeploy status compose-up compose-down sizes cgroup-check

## Cluster kind 3 node + ingress-nginx + metrics-server
cluster:
	kind create cluster --name $(CLUSTER) --config k8s/cluster/kind-config.yaml
	kubectl apply -f https://kind.sigs.k8s.io/examples/ingress/deploy-ingress-nginx.yaml
	kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
	kubectl -n kube-system patch deploy metrics-server --type=json \
	  -p='[{"op":"add","path":"/spec/template/spec/containers/0/args/-","value":"--kubelet-insecure-tls"}]'
	kubectl wait -n ingress-nginx --for=condition=ready pod -l app.kubernetes.io/component=controller --timeout=180s
	kubectl get nodes

cluster-down:
	kind delete cluster --name $(CLUSTER)

## Bangun semua image (konteks = root repo)
build:
	docker build -f docker/api.Dockerfile         --build-arg VERSION=$(TAG) -t changxue/api:$(TAG) .
	docker build -f docker/web.Dockerfile         --build-arg VERSION=$(TAG) --build-arg API_URL=$(WEB_API_URL) -t changxue/web:$(TAG) .
	docker build -f docker/nlp-service.Dockerfile --build-arg VERSION=$(TAG) -t changxue/nlp-service:$(TAG) .
	docker build -f docker/llm-service.Dockerfile --build-arg VERSION=$(TAG) -t changxue/llm-service:$(TAG) .

## Masukkan image lokal ke node kind (tanpa registry)
load:
	for s in $(SERVICES); do kind load docker-image changxue/$$s:$(TAG) --name $(CLUSTER); done

secrets:
	./k8s/create-secrets.sh docker/.env

## OVERLAY: demo | s1 | s2 | s2-nt2 | s3-1x4 | s3-2x2
deploy: secrets
	kubectl apply -k k8s/overlays/$(OVERLAY)
	kubectl -n $(NS) get pods,svc,deploy,hpa

undeploy:
	kubectl delete -k k8s/overlays/$(OVERLAY) --ignore-not-found

status:
	kubectl get pods,svc,deploy,hpa -n $(NS)

compose-up:
	cd docker && docker compose up --build

compose-down:
	cd docker && docker compose down

## Ukuran image → docs/image-sizes.md (tempel hasilnya)
sizes:
	docker images --format '| {{.Repository}} | {{.Tag}} | {{.Size}} |' | grep '^| changxue/'

## cgroup v2? (harus cgroup2fs agar data eksperimen Rakha sah)
cgroup-check:
	docker run --rm alpine stat -fc %T /sys/fs/cgroup
