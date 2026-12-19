# ASUMSI (kode milik Fajar belum ada): direktori `nlp-service/` berisi pyproject.toml, paket `nlp_service`
# dengan aplikasi ASGI `nlp_service.main:app`, port 8000, /healthz, /readyz, /v1/analyze, /v1/translate,
# dan kamus CC-CEDICT di `nlp-service/data/cedict_ts.u8`. Sesuaikan setelah kontrak final.
FROM python:3.12 AS build
WORKDIR /src
COPY nlp-service/ ./
RUN pip wheel --no-cache-dir --wheel-dir /wheels .

FROM python:3.12-slim
ARG VERSION=dev
LABEL org.opencontainers.image.title="changxue-nlp-service" org.opencontainers.image.version="$VERSION"
RUN useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin app
COPY --from=build /wheels /wheels
RUN pip install --no-cache-dir /wheels/*.whl uvicorn && rm -rf /wheels
COPY --chown=10001:10001 nlp-service/data /data
ENV PYTHONUNBUFFERED=1 CEDICT_PATH=/data/cedict_ts.u8
USER 10001
EXPOSE 8000
# uvicorn sebagai PID 1 menerima SIGTERM langsung.
CMD ["uvicorn", "nlp_service.main:app", "--host", "0.0.0.0", "--port", "8000"]
