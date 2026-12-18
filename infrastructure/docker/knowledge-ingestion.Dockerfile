# syntax=docker/dockerfile:1.7
# WaiveNexa AI — knowledge ingestion service (backend/existing-services/knowledge-ingestion, Python stdlib HTTP server).
# Extracts text from uploads (PDF/Office/images via Tesseract OCR) and crawls public websites.
#   docker build -f infrastructure/docker/knowledge-ingestion.Dockerfile -t wavenexa/knowledge-ingestion .
# The service listens on port 4101 (fixed in server.py); INGESTION_BIND selects the interface.

ARG PYTHON_IMAGE=python:3.13-slim

FROM ${PYTHON_IMAGE} AS runtime
ARG VERSION=dev
ARG REVISION=unknown
ARG CREATED=unknown
LABEL org.opencontainers.image.title="wavenexa-knowledge-ingestion" \
      org.opencontainers.image.description="WaiveNexa AI knowledge extraction and crawling" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.created="${CREATED}" \
      org.opencontainers.image.vendor="WaiveNexa AI"
RUN apt-get update \
 && apt-get install -y --no-install-recommends tesseract-ocr tini \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/existing-services/knowledge-ingestion/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/existing-services/knowledge-ingestion/server.py .
COPY --chmod=0755 infrastructure/docker/rootfs/usr/local/bin/secrets-env /usr/local/bin/secrets-env
RUN sed -i 's/\r$//' /usr/local/bin/secrets-env
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    INGESTION_BIND=0.0.0.0 \
    APP_VERSION=${VERSION} \
    SERVICE_NAME=knowledge-ingestion
USER 65534:65534
EXPOSE 4101
# The server only answers POST, so health = the port accepts connections.
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=5 \
  CMD python -c "import socket; socket.create_connection(('127.0.0.1', 4101), 3).close()" || exit 1
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/secrets-env"]
CMD ["python", "-B", "server.py"]
