# nlp-service (Fajar): FastAPI, port 8000. Data (kamus, model LightGBM) dan prompt disalin ke image;
# bobot LLM TIDAK ada di sini (ada di llm-service). Siapkan data lebih dulu: python model/fetch_data.py && python model/train_hsk.py
FROM python:3.12 AS build
WORKDIR /src
COPY nlp-service/ ./
RUN pip wheel --no-cache-dir --wheel-dir /wheels .

FROM python:3.12-slim
ARG VERSION=dev
LABEL org.opencontainers.image.title="changxue-nlp-service" org.opencontainers.image.version="$VERSION"
# LightGBM memuat libgomp.so.1 (OpenMP); image slim tidak menyertakannya.
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
RUN useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin app
COPY --from=build /wheels /wheels
RUN pip install --no-cache-dir /wheels/*.whl uvicorn && rm -rf /wheels
COPY --chown=10001:10001 nlp-service/data /data
COPY --chown=10001:10001 model/prompts /prompts
ENV PYTHONUNBUFFERED=1 DATA_DIR=/data PROMPT_PATH=/prompts/translate_v1.json
USER 10001
EXPOSE 8000
# uvicorn sebagai PID 1 menerima SIGTERM langsung.
CMD ["uvicorn", "nlp_service.main:app", "--host", "0.0.0.0", "--port", "8000"]
