#!/bin/bash
# Peringatan dini disk VM penuh.
#
# Dipasang lewat cron milik bmkg_obs (tanpa root), sekali sehari pukul 07.00 WIB:
#   crontab -e
#   0 7 * * * bash /home/bmkg_obs/apps/deploy/cek-disk.sh >> /home/bmkg_obs/cek-disk.log 2>&1
#
# Baris "PERINGATAN" muncul di log begitu sisa disk turun di bawah ambang.
set -uo pipefail

AMBANG_GB=${AMBANG_GB:-8}
SISA_GB=$(df -BG --output=avail / | tail -1 | tr -dc '0-9')
PAKAI_PERSEN=$(df --output=pcent / | tail -1 | tr -dc '0-9')
WAKTU=$(date '+%Y-%m-%d %H:%M:%S')

echo "[$WAKTU] sisa ${SISA_GB} GB, terpakai ${PAKAI_PERSEN}%"

if [ "$SISA_GB" -lt "$AMBANG_GB" ]; then
  echo "[$WAKTU] PERINGATAN: sisa disk ${SISA_GB} GB, di bawah ambang ${AMBANG_GB} GB."
  echo "    Pemakai ruang terbesar:"
  du -sh /home/bmkg_obs/apps/releases /home/bmkg_obs/.vscode-server /home/bmkg_obs/.npm \
         /home/bmkg_obs/apps/shared/uploads /home/bmkg_obs/apps/shared/satelit 2>/dev/null | sort -h | tail -5 | sed 's/^/      /'
  echo "    Langkah pertama yang aman: bash /home/bmkg_obs/apps/deploy/bersihkan-rilis.sh"
fi
