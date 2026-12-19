ROOT_NET ?= changxue-app_default

.PHONY: up down logs repro mlflow-ui lint-prom

up:
	docker compose -f docker-compose.yml up -d

down:
	docker compose -f docker-compose.yml down

logs:
	docker compose -f docker-compose.yml logs -f

repro:
	dvc repro

mlflow-ui:
	@echo http://localhost:5001

lint-prom:
	docker run --rm -v "$(CURDIR)/prometheus:/p" --entrypoint promtool prom/prometheus check config /p/prometheus.yml
