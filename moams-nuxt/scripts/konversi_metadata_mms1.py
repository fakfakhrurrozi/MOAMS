"""Mengubah berkas metadata SN peralatan MMS-1 (MAWS dan VAWS) menjadi JSON.

Hasilnya, server/utils/mms1-metadata.json, dibaca oleh migrasi
server/utils/migrations/mms1-metadata.ts saat aplikasi dinyalakan. Migrasi itu
mengganti Kode Aset dengan WIGOS-ID, mengisi BMKG ID kapal VAWS, dan mengisi
daftar sensor/perangkat beserta serial number-nya.

Jalankan dari folder moams-nuxt:
  python scripts/konversi_metadata_mms1.py \
    --maws "../Metadata SN Peralatan MMS-1 MAWS.xlsx" \
    --vaws "../Metadata SN Peralatan MMS-1 VAWS.xlsx"

Setiap baris peralatan dipetakan ke jenis sensor dan besaran MOAMS di sini,
bukan di server, agar keputusan pemetaan mudah ditinjau dalam satu berkas.
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from typing import Any

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
KELUARAN = ROOT / "server" / "utils" / "mms1-metadata.json"
KOSONG = {"", "N/A", "NA", "TBA", "-", "NONE"}


def teks(v: Any) -> str:
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return " ".join(str(v).replace("\xa0", " ").split())


def nilai(v: Any) -> str:
    """Serial number / IMEI; tanda kosong pada lembar kerja dianggap tidak ada."""
    t = teks(v)
    return "" if t.upper() in KOSONG else t


def kunci_lokasi(v: str) -> str:
    v = re.sub(r"^\d+\.\s*", "", v.upper())
    return " ".join(re.sub(r"[^A-Z0-9]+", " ", v).split())


# Nama lokasi pada nama sheet yang ejaannya berbeda dengan daftar WIGOS-ID.
ALIAS_MAWS = {"LUWUK": "TANGKIANG LUWUK", "ULEE LHEUEE": "ULEE LHEUE"}


def sensor(nama: str, jenis: str, besaran: list[tuple[str, str]], pabrikan: str = "", model: str = "") -> dict:
    """besaran: pasangan (besaran terukur, jenis sensor) bila satu perangkat
    mengukur lebih dari satu besaran, misalnya suhu dan kelembapan."""
    return {"name": nama, "sensorType": jenis, "quantities": [{"measuredQuantity": q, "sensorType": t} for q, t in besaran],
            "manufacturer": pabrikan, "model": model}


def perangkat(nama: str, jenis: str, pabrikan: str = "", model: str = "") -> dict:
    return {"name": nama, "sensorType": jenis, "quantities": [], "manufacturer": pabrikan, "model": model}


def petakan_maws(parameter: str, peralatan: str) -> dict | None:
    p, e = parameter.upper(), peralatan.upper()
    if p.startswith("WIND"):
        return sensor("Ventus Ultrasonic Wind Sensor", "Anemometer",
                      [("WIND_SPEED", "Anemometer"), ("WIND_DIRECTION", "Anemometer")], "Lufft", "Ventus")
    if "TEMPERATURE" in p and "HUMIDITY" in p:
        return sensor("OTT TRH", "Thermometer",
                      [("AIR_TEMPERATURE", "Thermometer"), ("RELATIVE_HUMIDITY", "Hygrometer")], "OTT HydroMet", "TRH")
    if p.startswith("BAROMETRIC"):
        return sensor("Sutron Baron", "Barometer", [("AIR_PRESSURE", "Barometer")], "Sutron", "Baron")
    if p.startswith("SOLAR"):
        return sensor("Kipp & Zonen CM6", "Pyranometer", [("SOLAR_RADIATION", "Pyranometer")], "Kipp & Zonen", "CM6")
    if "WATER LEVEL" in p and "RADAR" in p:
        return sensor("OTT RLS (Radar)", "Water Level Sensor", [("WATER_LEVEL", "Water Level Sensor")], "OTT HydroMet", "RLS")
    if "WATER LEVEL" in p and "BUBBLER" in p:
        return sensor("Sutron Bubbler", "Water Level Sensor", [("WATER_LEVEL", "Water Level Sensor")], "Sutron", "Bubbler")
    if p.startswith("WATER QUALITY"):
        return sensor("Sea-Bird HydroCAT-EP V2", "Water Quality Sonde", [("WATER_QUALITY", "Water Quality Sonde")],
                      "Sea-Bird Scientific", "HydroCAT-EP V2")
    if p.startswith("RAIN"):
        return sensor("Rain Gauge Tipping Bucket 0,2 mm/tip", "Rain Gauge", [("PRECIPITATION", "Rain Gauge")])
    if p.startswith("POWER"):
        return perangkat(peralatan, "Perangkat Catu Daya")
    if p.startswith("GSM"):
        if "SIM" in e:
            return perangkat("Telkomsel SIM Card", "Perangkat Komunikasi")
        return perangkat("Teltonika RUT240", "Perangkat Komunikasi", "Teltonika", "RUT240")
    if p.startswith("IRIDIUM"):
        return perangkat("Sutron Iridium Modem", "Perangkat Komunikasi", "Sutron", "Iridium Modem")
    if p.startswith("DCP"):
        return perangkat("Sutron 9210 XLite (DCP)", "Data Logger", "Sutron", "9210 XLite")
    if p.startswith("MANUAL"):
        return sensor("Tide Staff (observasi manual)", "Sensor Lainnya", [("WATER_LEVEL", "Sensor Lainnya")])
    return None


def baca_maws(berkas: Path) -> list[dict]:
    wb = load_workbook(berkas, data_only=True)
    wigos = {}
    for row in wb["WIGOS-ID"].iter_rows(min_row=2, values_only=True):
        if row[1] and row[2]:
            wigos[kunci_lokasi(teks(row[1]))] = teks(row[2])

    stasiun = []
    for ws in wb.worksheets[1:]:
        kunci = kunci_lokasi(ws.title)
        kunci = ALIAS_MAWS.get(kunci, kunci)
        komponen, parameter_aktif = [], ""
        for row in ws.iter_rows(min_row=2, values_only=True):
            parameter, peralatan = teks(row[0]), teks(row[1])
            if parameter:
                parameter_aktif = parameter
            if not peralatan:
                continue
            peta = petakan_maws(parameter_aktif, peralatan)
            if not peta:
                raise SystemExit(f"Baris MAWS tidak dikenali pada sheet {ws.title!r}: {parameter_aktif} / {peralatan}")
            sn = nilai(row[2])
            imei = nilai(row[3]) if len(row) > 3 else ""
            if peta["name"] == "Telkomsel SIM Card":
                # Kolom serial number SIM card berisi nomor kartu (MSISDN).
                peta["note"] = f"Nomor kartu SIM: {sn}" if sn else ""
            komponen.append({**peta, "serialNumber": sn, "imei": imei, "source": f"{parameter_aktif} | {peralatan}"})
        stasiun.append({"key": kunci, "sheet": ws.title.strip(), "wigosId": wigos.get(kunci), "components": komponen})

    tanpa_sheet = sorted(set(wigos) - {s["key"] for s in stasiun})
    if tanpa_sheet:
        raise SystemExit(f"WIGOS-ID MAWS tanpa sheet peralatan: {tanpa_sheet}")
    return sorted(stasiun, key=lambda s: s["key"])


def petakan_vaws(peralatan: str, model: str) -> dict | None:
    e = peralatan.upper()
    if e.startswith("NEPTUNE MARINE"):
        return perangkat("Neptune Marine Weather Station", "Data Logger", "", model)
    if e.startswith("TEMPERATURE SENSOR"):
        return sensor("Temperature Sensor", "Thermometer", [("AIR_TEMPERATURE", "Thermometer")], "", model)
    if e.startswith("HUMIDITY SENSOR"):
        return sensor("Humidity Sensor", "Hygrometer", [("RELATIVE_HUMIDITY", "Hygrometer")], "", model)
    if e.startswith("WIND SENSOR"):
        return sensor("Wind Sensor", "Anemometer", [("WIND_SPEED", "Anemometer"), ("WIND_DIRECTION", "Wind Vane")], "", model)
    if e.startswith("BAROMETER"):
        return sensor("Barometer", "Barometer", [("AIR_PRESSURE", "Barometer")], "", model)
    if e.startswith("SEA TEMPERATURE"):
        return sensor("Sea Temperature Sensor", "Thermometer", [("SEA_SURFACE_TEMPERATURE", "Thermometer")], "", model)
    if e.startswith("IRIDIUM BOARD"):
        return perangkat("Iridium Board", "Perangkat Komunikasi", "", model)
    if e.startswith("HP ALL-IN-ONE"):
        return perangkat("HP All-in-One PC", "Perangkat Pendukung", "", model)
    # Papan elektronik, terminal block, ADC, dan solar shield.
    return perangkat(peralatan, "Perangkat Pendukung", "", model)


def baca_lembar_vaws(ws) -> list[dict]:
    komponen: list[dict] = []
    for row in ws.iter_rows(min_row=2, values_only=True):
        row = tuple(row) + (None,) * (4 - len(row))
        peralatan, model, sn_mentah, imei_mentah = teks(row[0]), teks(row[1]), row[2], row[3]
        sn, imei = nilai(sn_mentah), nilai(imei_mentah)
        if "\n" in str(sn_mentah or ""):
            # Sebagian sheet menulis SN dan IMEI Iridium dalam satu sel.
            bagian = [nilai(b) for b in str(sn_mentah).splitlines()]
            sn, imei = bagian[0], imei or (bagian[1] if len(bagian) > 1 else "")
        if not peralatan:
            # Baris tanpa nama peralatan berisi IMEI untuk baris sebelumnya.
            if komponen and sn and not komponen[-1]["imei"]:
                komponen[-1]["imei"] = sn
            continue
        if not model and not sn:
            # Aksesori tanpa model dan serial number (dudukan antena, keyboard,
            # mouse, UPS) tidak dicatat sebagai komponen.
            continue
        peta = petakan_vaws(peralatan, model)
        komponen.append({**peta, "serialNumber": sn, "imei": imei, "source": f"{peralatan} | {model}"})
    return komponen


def baca_vaws(berkas: Path) -> list[dict]:
    wb = load_workbook(berkas, data_only=True)
    identitas = {}
    for row in wb["WIGOS-ID"].iter_rows(min_row=2, values_only=True):
        if not row[0]:
            continue
        nomor = int(re.search(r"_(\d+)$", teks(row[0])).group(1))
        identitas[nomor] = {"bmkgId": teks(row[0]), "wigosId": teks(row[1]), "vesselName": teks(row[2])}

    per_nomor: dict[int, list[tuple[str, list[dict]]]] = {}
    for ws in wb.worksheets[1:]:
        m = re.search(r"#\s*0*(\d+)", ws.title)
        if not m:
            continue  # sheet templat tanpa nomor VAWS
        per_nomor.setdefault(int(m.group(1)), []).append((ws.title.strip(), baca_lembar_vaws(ws)))

    stasiun = []
    for nomor in sorted(set(per_nomor) | set(identitas)):
        lembar = per_nomor.get(nomor, [])
        # Nomor yang punya dua sheet berisi data yang sama; pakai sheet dengan
        # serial number terbanyak, dan sheet terakhir bila jumlahnya sama.
        terpilih = max(enumerate(lembar), key=lambda x: (sum(1 for k in x[1][1] if k["serialNumber"]), x[0]))[1] if lembar else None
        info = identitas.get(nomor, {})
        stasiun.append({
            "number": nomor,
            "bmkgId": info.get("bmkgId") or f"MMS1_VAWS_{nomor}",
            "wigosId": info.get("wigosId"),
            "vesselName": info.get("vesselName"),
            "sheet": terpilih[0] if terpilih else None,
            "otherSheets": [nama for nama, _ in lembar if not terpilih or nama != terpilih[0]],
            "components": terpilih[1] if terpilih else [],
        })
    return stasiun


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--maws", required=True, type=Path)
    ap.add_argument("--vaws", required=True, type=Path)
    ap.add_argument("--out", type=Path, default=KELUARAN)
    a = ap.parse_args()

    hasil = {
        "version": "mms1-metadata-2026-10",
        "sources": [a.maws.name, a.vaws.name],
        "maws": baca_maws(a.maws),
        "vaws": baca_vaws(a.vaws),
    }
    a.out.write_text(json.dumps(hasil, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    maws_tanpa_wigos = [s["key"] for s in hasil["maws"] if not s["wigosId"]]
    vaws_tanpa_wigos = [s["number"] for s in hasil["vaws"] if not s["wigosId"]]
    vaws_tanpa_sheet = [s["number"] for s in hasil["vaws"] if not s["sheet"]]
    print(f"Ditulis: {a.out}")
    print(f"MAWS: {len(hasil['maws'])} stasiun, tanpa WIGOS-ID: {maws_tanpa_wigos}")
    print(f"VAWS: {len(hasil['vaws'])} kapal, tanpa WIGOS-ID: {vaws_tanpa_wigos}, tanpa sheet peralatan: {vaws_tanpa_sheet}")


if __name__ == "__main__":
    main()
