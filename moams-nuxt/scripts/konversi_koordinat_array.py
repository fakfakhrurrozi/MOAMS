"""Mengubah "List koordinat dan frekuensi_Array.xlsx" menjadi JSON.

Hasilnya, server/utils/hf-radar-sites.json, dibaca migrasi
server/utils/migrations/hf-radar.ts untuk menamai ulang, melengkapi koordinat
dan frekuensi, serta mendaftarkan site HF Radar Array yang sudah terpasang.

Jalankan dari folder moams-nuxt:
  python scripts/konversi_koordinat_array.py --berkas "../List koordinat dan frekuensi_Array.xlsx"
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
KELUARAN = ROOT / "server" / "utils" / "hf-radar-sites.json"


def teks(v) -> str:
    return " ".join(str(v).split()) if v is not None else ""


def angka(v):
    try:
        return float(str(v).strip())
    except (TypeError, ValueError):
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--berkas", required=True, type=Path)
    ap.add_argument("--out", type=Path, default=KELUARAN)
    a = ap.parse_args()

    ws = load_workbook(a.berkas, data_only=True).worksheets[0]
    sites, aoi_no, aoi_nama = [], None, ""
    for row in ws.iter_rows(min_row=2, values_only=True):
        if not row[2]:
            continue
        if row[0] is not None:
            aoi_no, aoi_nama = int(row[0]), teks(row[1])
        sites.append({
            "aoi": aoi_no,
            "aoiName": aoi_nama,
            "site": teks(row[2]),
            "frequency": teks(row[3]).replace("Mhz", "MHz"),
            "longitude": angka(row[4]),
            "latitude": angka(row[5]),
            "status": teks(row[6]),
            "type": teks(row[7]),
        })
    a.out.write_text(json.dumps({"source": a.berkas.name, "sites": sites}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    arrays = [s for s in sites if s["type"] == "Array"]
    print(f"Ditulis: {a.out}")
    print(f"  array: {len(arrays)} site ({sum(1 for s in arrays if s['status'] == 'Installed')} terpasang, {sum(1 for s in arrays if s['status'] == 'Plan')} rencana)")
    print(f"  monopole: {sum(1 for s in sites if s['type'] == 'Monopole')} site")


if __name__ == "__main__":
    main()
