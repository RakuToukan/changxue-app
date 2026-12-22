# Bobot model TIDAK di image: disimpan di volume /models (PVC di k8s, volume bernama di compose).
# Pin setelah build pertama berhasil: --build-arg OLLAMA_VERSION=0.x.y (lihat tag di hub.docker.com/r/ollama/ollama)
ARG OLLAMA_VERSION=latest
FROM ollama/ollama:${OLLAMA_VERSION} AS ollama
# Cluster kind tidak punya GPU: buang pustaka CUDA/MLX (~4 GB) dan header, sisakan runtime CPU (+ Vulkan kecil).
RUN rm -rf /usr/lib/ollama/cuda_* /usr/lib/ollama/mlx_* /usr/lib/ollama/rocm* /usr/lib/ollama/include

FROM ubuntu:24.04
ARG VERSION=dev
LABEL org.opencontainers.image.title="changxue-llm-service" org.opencontainers.image.version="$VERSION"
# ca-certificates: ollama pull lewat HTTPS ke registry.ollama.ai
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=ollama /usr/bin/ollama /usr/bin/ollama
COPY --from=ollama /usr/lib/ollama /usr/lib/ollama
COPY docker/llm/pull-model.sh /usr/local/bin/pull-model.sh
RUN sed -i 's/\r$//' /usr/local/bin/pull-model.sh && chmod 755 /usr/local/bin/pull-model.sh && mkdir -p /models && chown 10001:10001 /models
ENV OLLAMA_MODELS=/models OLLAMA_HOST=0.0.0.0:11434 HOME=/tmp
USER 10001
EXPOSE 11434
ENTRYPOINT ["/usr/bin/ollama"]
CMD ["serve"]
