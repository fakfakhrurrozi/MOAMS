# Layanan pemrosesan produk satelit (PRD produk-satelit/prd/09 §3.2).
# Hanya mendengar di 127.0.0.1:8096 milik VM. Menulis ke /data (folder bersama
# /home/bmkg_obs/apps/shared/satelit). Kredensial dari .env (tidak ikut image).
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 MPLCONFIGDIR=/tmp/matplotlib \
    CARTOPY_DATA_DIR=/opt/cartopy HOME=/tmp SATELIT_DATA_DIR=/data
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
# Natural Earth (darat & garis pantai 10m/110m) dibenamkan saat build: container
# read-only dan render tidak boleh mengunduh saat berjalan.
RUN mkdir -p /opt/cartopy && python -c "import cartopy, cartopy.feature as f; cartopy.config['data_dir']='/opt/cartopy'; \
[list(f.NaturalEarthFeature('physical', n, r).geometries()) for n in ('land', 'coastline') for r in ('10m', '110m')]"
COPY satelit ./satelit
COPY app.py .
RUN useradd --system --uid 10001 layanan && chmod -R a+rX /opt/cartopy
USER layanan
EXPOSE 8096
HEALTHCHECK --interval=60s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8096/kesehatan', timeout=4)"
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8096", "--workers", "1"]
