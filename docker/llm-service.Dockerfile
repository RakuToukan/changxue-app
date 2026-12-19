# Bobot model TIDAK di image: disimpan di volume /models (PVC di k8s, volume bernama di compose).
FROM ollama/ollama:latest
ARG VERSION=dev
LABEL org.opencontainers.image.title="changxue-llm-service" org.opencontainers.image.version="$VERSION"
COPY docker/llm/pull-model.sh /usr/local/bin/pull-model.sh
RUN chmod 755 /usr/local/bin/pull-model.sh && mkdir -p /models && chown 10001:10001 /models
ENV OLLAMA_MODELS=/models OLLAMA_HOST=0.0.0.0:11434 HOME=/tmp
USER 10001
EXPOSE 11434
