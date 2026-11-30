# Layanan analisis Laporan Kecelakaan Kapal (grafik + DOCX).
# Hanya mendengar di 127.0.0.1:8095 milik VM; tidak menyimpan data dan tidak
# memegang kredensial. Jalankan dengan docker-compose.yml di folder ini.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 MPLCONFIGDIR=/tmp/matplotlib
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py ./
COPY templat ./templat
RUN useradd --system --uid 10001 layanan
USER layanan
EXPOSE 8095
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8095", "--workers", "2"]
