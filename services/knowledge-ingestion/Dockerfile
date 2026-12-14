FROM python:3.13-slim
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir 'pypdf>=6,<7' 'Pillow>=12,<13' 'langdetect>=1.0.9,<2'
WORKDIR /app
COPY server.py .
USER 65534:65534
ENV INGESTION_BIND=0.0.0.0
EXPOSE 4101
CMD ["python", "-B", "server.py"]
