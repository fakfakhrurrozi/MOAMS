#!/bin/bash
# Membersihkan folder rilis lama di VM.
#
# Kebijakan: menyisakan rilis yang sedang aktif ditambah 2 rilis terbaru
# sesudahnya sebagai cadangan untuk rollback. Sisanya dihapus.
#
# Secara bawaan hanya MENAMPILKAN apa yang akan dihapus. Untuk benar-benar
# menghapus, tambahkan --hapus:
#   bash bersihkan-rilis.sh            # simulasi, tidak menghapus apa pun
#   bash bersihkan-rilis.sh --hapus    # menghapus
set -euo pipefail

BASE=/home/bmkg_obs/apps/releases
SIMPAN_CADANGAN=2
HAPUS=0
[ "${1:-}" = "--hapus" ] && HAPUS=1

AKTIF=$(readlink -f /home/bmkg_obs/apps/moams 2>/dev/null || true)
echo "Rilis aktif       : ${AKTIF:-(tidak ada symlink aktif)}"
echo "Cadangan disimpan : $SIMPAN_CADANGAN rilis terbaru selain yang aktif"
echo

# Urut berdasarkan waktu ubah, terbaru dahulu. Hanya folder, bukan tarball.
mapfile -t SEMUA < <(find "$BASE" -maxdepth 1 -mindepth 1 -type d -printf '%T@ %p\n' | sort -rn | cut -d' ' -f2-)

SIMPAN=()
[ -n "$AKTIF" ] && SIMPAN+=("$AKTIF")
for DIR in "${SEMUA[@]}"; do
  [ "${#SIMPAN[@]}" -gt "$SIMPAN_CADANGAN" ] && break
  [ "$DIR" = "$AKTIF" ] && continue
  SIMPAN+=("$DIR")
done

disimpan() { local d="$1"; for s in "${SIMPAN[@]}"; do [ "$s" = "$d" ] && return 0; done; return 1; }

TOTAL=0
echo "== DISIMPAN =="
for DIR in "${SEMUA[@]}"; do
  disimpan "$DIR" && echo "  $(du -sh "$DIR" | cut -f1)  $(basename "$DIR")$([ "$DIR" = "$AKTIF" ] && echo '  <- aktif')"
done
echo
echo "== DIHAPUS =="
for DIR in "${SEMUA[@]}"; do
  disimpan "$DIR" && continue
  UKURAN=$(du -sk "$DIR" | cut -f1)
  TOTAL=$((TOTAL + UKURAN))
  echo "  $(du -sh "$DIR" | cut -f1)  $(basename "$DIR")"
  [ "$HAPUS" = "1" ] && rm -rf "$DIR"
done

# Tarball rilis lama ikut dibersihkan, kecuali milik rilis yang disimpan.
echo
echo "== TARBALL LAMA =="
for TGZ in "$BASE"/*.tar.gz /home/bmkg_obs/apps/*.tar.gz; do
  [ -e "$TGZ" ] || continue
  NAMA=$(basename "$TGZ" .tar.gz)
  PERLU=0
  for s in "${SIMPAN[@]}"; do [ "$(basename "$s")" = "$NAMA" ] && PERLU=1; done
  [ "$PERLU" = "1" ] && { echo "  disimpan: $(basename "$TGZ")"; continue; }
  UKURAN=$(du -sk "$TGZ" | cut -f1)
  TOTAL=$((TOTAL + UKURAN))
  echo "  dihapus : $(du -sh "$TGZ" | cut -f1)  $(basename "$TGZ")"
  [ "$HAPUS" = "1" ] && rm -f "$TGZ"
done

echo
echo "Total ruang: $((TOTAL / 1024)) MB"
if [ "$HAPUS" = "1" ]; then
  echo "STATUS: sudah dihapus."
  df -h / | tail -1
else
  echo "STATUS: simulasi saja, belum ada yang dihapus. Tambahkan --hapus untuk menjalankan."
fi
