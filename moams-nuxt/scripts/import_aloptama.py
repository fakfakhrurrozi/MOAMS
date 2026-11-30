from __future__ import annotations

import argparse, json, re, unicodedata
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any
from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
UNKNOWN = "Belum Teridentifikasi"

def txt(v: Any) -> str:
    if v is None: return ""
    if isinstance(v, float) and v.is_integer(): return str(int(v))
    return str(v).strip()

def num(v: Any, default=0.0) -> float:
    try: return float(v)
    except (TypeError, ValueError): return default

def integer(v: Any) -> int | None:
    try: return int(float(v))
    except (TypeError, ValueError): return None

def slug(v: str) -> str:
    v = unicodedata.normalize("NFKD", v).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", v).strip("-")

def norm(v: str) -> str:
    v = v.upper().replace("KM.", "KM ").replace("KMP.", "KMP ")
    v = re.sub(r"^#\d+\s*-\s*", "", v)
    v = re.sub(r"^(MAWS|VAWS)\s+", "", v)
    return " ".join(re.sub(r"[^A-Z0-9]+", " ", v).split())

def coords(raw_lon: Any, raw_lat: Any) -> tuple[float, float]:
    lon, lat = num(raw_lon), num(raw_lat)
    if abs(lon) <= 90 and abs(lat) > 90: lon, lat = lat, lon
    return (round(lat, 7), round(lon, 7)) if abs(lat) <= 90 and abs(lon) <= 180 else (0, 0)

def province(v: Any) -> str:
    value = " ".join(txt(v).split())
    return {"Jakarta": "DKI Jakarta", "Yogyakarta": "DI Yogyakarta", "Sumatra Barat": "Sumatera Barat"}.get(value, value or UNKNOWN)

def physical_status(v: Any) -> tuple[str, str]:
    value = txt(v).lower()
    if "mati" in value or "tidak ada data" in value or "offline" in value: return "INACTIVE", "NEEDS_ATTENTION"
    return "ACTIVE", "GOOD"

def api_status(station: dict | None) -> tuple[str, str]:
    value = txt((station or {}).get("status")).upper().replace(" ", "_")
    if value == "WARNING": return "MAINTENANCE", "NEEDS_ATTENTION"
    if value in {"OFFLINE", "NO_DATA", "NODATA"}: return "INACTIVE", "NEEDS_ATTENTION"
    return "ACTIVE", "GOOD"

def maker_model(v: Any) -> tuple[str, str]:
    value = " ".join(txt(v).split())
    for maker in ("Campbell Scientific", "Vaisala", "CODAR", "RUTTER"):
        if value.lower().startswith(maker.lower()): return maker, value[len(maker):].strip() or UNKNOWN
    return (value, UNKNOWN) if value else (UNKNOWN, UNKNOWN)

def iso(v: Any) -> str | None:
    if isinstance(v, (date, datetime)): return v.isoformat()[:10]
    value = txt(v)
    return value[:10] if re.match(r"^\d{4}-\d{2}-\d{2}", value) else None

def monitoring_maps(data: dict) -> tuple[dict, dict]:
    result = {"MAWS": {}, "VAWS": {}}
    for station in data.get("monitoring", {}).get("stations", []):
        system = txt(station.get("system")).upper()
        if system in result: result[system][norm(txt(station.get("stationName")))] = station
    aliases = {
        "KMP LABUAN HAJI": "KMP LABUHAN HAJI", "KMP DALENTEWOBA": "KMP DALENTE WOBA",
        "KM DHARMA FERRY III": "KM DHARMA FERRY 3", "KM DHARMA RUCITRA IX": "KM DHARMA RUCITRA 9",
        "KM BAHTERA NUSANTARA II": "KMP BAHTERA NUSANTARA 02", "KM DHARMA FERRY II": "KM DHARMA FERRY 2",
        "KMP ACEH HEBAT I": "KMP ACEH HEBAT 1"
    }
    for source, target in aliases.items():
        if norm(target) in result["VAWS"]: result["VAWS"][norm(source)] = result["VAWS"][norm(target)]
    return result["MAWS"], result["VAWS"]

def asset(**v: Any) -> dict:
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    result = {
        "id": v["id"], "code": v["code"], "name": v["name"], "assetType": v["asset_type"],
        "category": v["category"], "vendor": v.get("vendor", UNKNOWN), "model": v.get("model", UNKNOWN),
        "serialNumber": v.get("serial", ""), "procurementYear": v.get("year"), "installationDate": v.get("installed"),
        "status": v.get("status", "ACTIVE"), "province": v.get("province", UNKNOWN), "regency": v.get("regency", UNKNOWN),
        "latitude": v.get("lat", 0), "longitude": v.get("lon", 0), "notes": v.get("notes", ""),
        "inventoryNumber": v.get("inventory", v["code"]), "description": v.get("notes", ""), "ownershipUnit": "PUSMETMAR",
        "condition": v.get("condition", "GOOD"), "criticality": "IMPORTANT", "operatingEnvironment": v.get("environment", "COASTAL"),
        "siteName": v.get("site", v["name"]), "elevationMeters": 0, "measuredQuantities": v.get("measurements", []),
        "samplingIntervalSeconds": 60, "transmissionIntervalMinutes": 10, "powerSource": "GRID_SOLAR",
        "communicationMethods": ["GSM"], "telemetryProvider": "BMKG_NETWORK", "ipRating": "IP66",
        "calibrationIntervalMonths": 12, "technicalContactName": "Tim Teknis Maritim",
        "custodianName": v.get("custodian", "Pusat Meteorologi Maritim"), "monitoringSystem": v.get("system", ""),
        "monitoringStationName": v.get("station", ""), "sourceSystem": "DAFTAR_ALOPTAMA_XLSX",
        "sourceSheet": v["sheet"], "sourceReference": v["reference"], "createdAt": now, "updatedAt": now
    }
    return {k: value for k, value in result.items() if value is not None}

def parse(workbook: Path, data: dict) -> list[dict]:
    wb = load_workbook(workbook, read_only=True, data_only=True)
    maws_api, vaws_api = monitoring_maps(data)
    out: list[dict] = []
    weather = ["AIR_TEMPERATURE", "RELATIVE_HUMIDITY", "AIR_PRESSURE", "WIND_SPEED", "WIND_DIRECTION", "PRECIPITATION"]

    for r in wb["AWS Existing"].iter_rows(values_only=True):
        no, inventory, name = integer(r[0]), txt(r[1]), txt(r[2])
        if not no or not name: continue
        lat, lon = coords(r[9], r[8]); vendor, model = maker_model(r[11])
        out.append(asset(id=f"xlsx-aws-{slug(inventory or str(no))}", code=f"AWS-{no:03d}", name=name,
            asset_type="AWS Maritim", category="AWS_MARITIM", vendor=vendor, model=model, serial=inventory, year=integer(r[10]),
            province=province(r[3]), regency=txt(r[4]) or UNKNOWN, lat=lat, lon=lon, inventory=inventory,
            custodian=txt(r[7]) or "Pusat Meteorologi Maritim", measurements=weather, sheet="AWS Existing", reference=inventory or str(no)))

    for r in wb["Lokasi MAWS"].iter_rows(values_only=True):
        no, name = integer(r[0]), txt(r[1])
        if not no or not name: continue
        station = maws_api.get(norm(name)); status, condition = api_status(station) if station else physical_status(r[14])
        lat, lon = coords(r[12], r[13]); notes = "; ".join(x for x in [txt(r[16]), f"Kecamatan: {txt(r[9])}" if txt(r[9]) else "", f"Kelurahan/Desa: {txt(r[10])}" if txt(r[10]) else ""] if x)
        out.append(asset(id=f"xlsx-maws-{no:03d}", code=f"MAWS-{no:03d}", name=name, asset_type="MAWS", category="MAWS",
            serial=f"MAWS-{no:03d}", year=integer(r[15]), status=status, condition=condition, province=province(r[7]),
            regency=txt(r[8]) or UNKNOWN, lat=lat, lon=lon, notes=notes, site=txt(r[2]) or name,
            custodian=txt(r[11]) or "Pusat Meteorologi Maritim", system="MAWS", station=txt((station or {}).get("stationName")),
            measurements=weather, sheet="Lokasi MAWS", reference=str(no)))

    for r in wb["Lokasi VAWS"].iter_rows(values_only=True):
        no, vessel = integer(r[0]), txt(r[2])
        if not no or not vessel: continue
        station = vaws_api.get(norm(vessel)); status, condition = api_status(station); vaws_id, imei = txt(r[1]), txt(r[3])
        out.append(asset(id=f"xlsx-vaws-{slug(vaws_id or str(no))}", code=vaws_id or f"VAWS-{no:03d}", name=vessel,
            asset_type="VAWS", category="VAWS", serial=imei or vaws_id, installed=iso(r[4]), status=status, condition=condition,
            province="Lokasi Bergerak", regency="Kapal/Vessel", notes=txt(r[5]), inventory=vaws_id, environment="VESSEL",
            custodian=txt(r[6]) or "Operator Kapal", system="VAWS", station=txt((station or {}).get("stationName")),
            measurements=weather[:-1] + ["VISIBILITY"], sheet="Lokasi VAWS", reference=vaws_id or str(no)))

    for r in wb["Lokasi Radar"].iter_rows(values_only=True):
        no, raw = integer(r[0]), txt(r[1])
        if not no or not raw: continue
        site_id, location = txt(r[12]), txt(r[13]); name = f"{raw} {location or site_id or no}" if raw in {"HF Radar", "X-Band Radar"} else raw
        xband = "X-Band" in raw
        is_array = "Array" in raw
        category = "RADAR_MARITIM" if xband else "HF_RADAR_ARRAY" if is_array else "HF_RADAR_MONOPOLES"
        kind = "Radar Maritim" if xband else "HF Radar Array" if is_array else "HF Radar Monopoles"
        status, condition = physical_status(r[10]); lat, lon = coords(r[7], r[8]); vendor, model = maker_model(r[9])
        if vendor == UNKNOWN: model = "X-Band Radar" if xband else "HF Radar"
        notes = "; ".join(x for x in [txt(r[15]), txt(r[16]), txt(r[17])] if x)
        out.append(asset(id=f"xlsx-radar-{no:03d}", code=f"RADAR-{no:03d}", name=name, asset_type=kind, category=category,
            vendor=vendor, model=model, serial=site_id or f"RADAR-{no:03d}", year=integer(r[11]), status=status, condition=condition,
            province=province(r[2]), regency=txt(r[3]) or UNKNOWN, lat=lat, lon=lon, notes=notes, inventory=site_id or f"RADAR-{no:03d}",
            site=location or name, custodian=txt(r[6]) or "Pusat Meteorologi Maritim",
            measurements=["VESSEL_TARGET"] if xband else ["SURFACE_CURRENT_SPEED", "SURFACE_CURRENT_DIRECTION", "WAVE_HEIGHT"],
            sheet="Lokasi Radar", reference=str(no)))
    return out

def ensure_catalog(data: dict, group: str, value: str, parent: str | None = None) -> None:
    catalogs = data.setdefault("catalogs", [])
    if any(x.get("group") == group and x.get("value") == value and x.get("parentValue") == parent for x in catalogs): return
    item = {"id": f"catalog-import-{len(catalogs)+1:04d}", "group": group, "value": value, "label": value,
            "active": True, "createdAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")}
    if parent: item["parentValue"] = parent
    catalogs.append(item)

def main() -> None:
    parser = argparse.ArgumentParser(description="Impor Daftar Aloptama ke MOAMS")
    parser.add_argument("--workbook", type=Path, default=ROOT.parent / "Daftar Aloptama.xlsx")
    parser.add_argument("--data", type=Path, default=ROOT / "server/data/moams-data.json")
    parser.add_argument("--remove-seed-data", action="store_true", help="Hapus enam record contoh bawaan MOAMS")
    parser.add_argument("--dry-run", action="store_true"); args = parser.parse_args()
    data = json.loads(args.data.read_text(encoding="utf-8")); imported = parse(args.workbook, data)
    for a in imported:
        for group, value, parent in [("ASSET_CATEGORY", a["category"], None), ("ASSET_TYPE", a["assetType"], a["category"]),
            ("MANUFACTURER", a["vendor"], None), ("MODEL", a["model"], a["vendor"]), ("PROVINCE", a["province"], None),
            ("REGENCY", a["regency"], a["province"])]: ensure_catalog(data, group, value, parent)
    current = data.setdefault("assets", []); by_id = {a.get("id"): a for a in current}; by_name = {norm(txt(a.get("name"))): a for a in current}
    created = updated = 0
    for incoming in imported:
        old = by_id.get(incoming["id"]) or by_name.get(norm(incoming["name"]))
        if old:
            old_id, old_code = old.get("id"), old.get("code"); old.update(incoming); old["id"], old["code"] = old_id, old_code; updated += 1
        else: current.append(incoming); by_id[incoming["id"]] = incoming; created += 1
    removed = 0
    if args.remove_seed_data:
        seed_ids = {f"ast-000{i}" for i in range(1, 7)}
        kept = [a for a in current if a.get("id") not in seed_ids or a.get("sourceSystem") == "DAFTAR_ALOPTAMA_XLSX"]
        removed = len(current) - len(kept); data["assets"] = current = kept
        seed_records = {
            "maintenance": {f"mnt-ast-000{i}" for i in range(1, 7)},
            "calibration": {f"cal-ast-000{i}" for i in range(1, 7)},
            "documents": {"doc-001", "doc-002"}
        }
        for collection, ids in seed_records.items():
            data[collection] = [item for item in data.get(collection, []) if item.get("id") not in ids]
    report = {"workbookAssets": len(imported), "created": created, "updated": updated, "totalAssets": len(current),
              "monitoringMapped": sum(bool(a.get("monitoringStationName")) for a in imported), "seedAssetsRemoved": removed, "dryRun": args.dry_run}
    if not args.dry_run:
        temp = args.data.with_suffix(".json.tmp"); temp.write_text(json.dumps(data, ensure_ascii=False, indent=2)+"\n", encoding="utf-8"); temp.replace(args.data)
    print(json.dumps(report, ensure_ascii=False))

if __name__ == "__main__": main()
