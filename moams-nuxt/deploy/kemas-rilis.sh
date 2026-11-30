#!/bin/bash
# Memaketkan MOAMS menjadi tarball rilis.
#
# Jalankan dari folder moams-nuxt di komputer pengembang:
#   bash deploy/kemas-rilis.sh
#
# Yang TIDAK ikut dipaket, dan alasannya:
#   node_modules, .output, .nuxt  -> dibangun ulang di VM oleh npm ci && npm run build
#   server/data/uploads           -> arsip berkas milik VM, ada di apps/shared/uploads
#   server/data/vaws-trajectory   -> data monitoring lokal, VM mengisinya sendiri
#   server/data/xband, aws-maritim, radar -> laporan monitoring lokal; VM menyimpannya di PostgreSQL
#   server/data/moams-data.json   -> data lokal; VM memakai PostgreSQL
#   server/data/side-*            -> status lokal (Drive, posisi VAWS, pengaturan MCP) + berkas .tmp; VM memakai PostgreSQL
#   server/data/mcp-log.jsonl     -> log MCP lokal; VM memakai tabel moams_mcp_log
#   server/data/insiden           -> hasil run dan DOCX Laporan Kecelakaan Kapal lokal; VM menyimpannya di apps/shared/insiden
#   server/data/satelit*          -> data produk satelit lokal (sintetis/asli, >1 GB); VM memakai NUXT_SATELIT_DIR
#   .env                          -> kredensial; VM memakai /home/bmkg_obs/apps/.env.moams
#   *.docx, *.pdf                 -> petunjuk teknis, dibagikan terpisah di luar rilis
#   _qa-*.png, _perf-*, parked/   -> artefak uji dan halaman lama, bukan bagian aplikasi
#   __pycache__                   -> cache Python dari skrip impor
#   layanan-analisis, layanan-satelit -> layanan Python dideploy terpisah ke apps/layanan-* (Docker);
#                                    folder lokalnya juga berisi .env, .venv, dan data
set -euo pipefail

cd "$(dirname "$0")/.."
NAMA="moams-$(date +%Y%m%d-%H%M%S)"
KELUARAN="../$NAMA.tar.gz"

tar -czf "$KELUARAN" \
  --exclude='./node_modules' \
  --exclude='./.output' \
  --exclude='./.nuxt' \
  --exclude='./.git' \
  --exclude='./server/data/uploads' \
  --exclude='./server/data/vaws-trajectory' \
  --exclude='./server/data/xband' \
  --exclude='./server/data/aws-maritim' \
  --exclude='./server/data/radar' \
  --exclude='./server/data/moams-data.json' \
  --exclude='./server/data/backups' \
  --exclude='./server/data/side-*' \
  --exclude='./server/data/mcp-log.jsonl' \
  --exclude='./server/data/insiden' \
  --exclude='./server/data/satelit' \
  --exclude='./server/data/satelit-asli' \
  --exclude='./.env' \
  --exclude='./*.log' \
  --exclude='./*.tar.gz' \
  --exclude='./*.tgz' \
  --exclude='./*.docx' \
  --exclude='./*.pdf' \
  --exclude='./_*' \
  --exclude='./parked' \
  --exclude='./layanan-analisis' \
  --exclude='./layanan-satelit' \
  --exclude='__pycache__' \
  .

echo "Paket rilis : $(readlink -f "$KELUARAN")"
echo "Ukuran      : $(du -h "$KELUARAN" | cut -f1)"
echo
echo "Periksa isi paket sebelum dikirim:"
echo "  tar -tzf $KELUARAN | grep -E 'uploads/|vaws-trajectory/|data/xband/|data/aws-maritim/|\\.env$' || echo '  (bersih)'"
echo
echo "Kirim dan pasang di VM:"
echo "  scp $KELUARAN bmkg_obs@100.81.60.113:/home/bmkg_obs/apps/releases/"
