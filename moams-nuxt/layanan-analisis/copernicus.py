"""Adapter Copernicus Marine L3 (blueprint 03-sources/04 dan 05-algorithms/04).

Dua produk:
- WAVE_GLO_PHY_SWH_L3_NRT_014_001: SWH altimeter along-track 1 Hz per satelit.
  Setiap sampel punya waktu dan koordinat sendiri -> SWATH_OBSERVATION.
- WIND_GLO_PHY_L3_NRT_012_002: angin scatterometer, grid harian 0,25 deg per
  satelit dan lintasan (naik/turun). Setiap sel memuat measurement_time,
  sehingga hanya sel yang diukur di dalam jendela kejadian yang dipakai.
  Tetap diberi label GRID_PRODUCT.

Kredensial dibaca Copernicus Marine Toolbox dari environment
(COPERNICUSMARINE_SERVICE_USERNAME / _PASSWORD) dan tidak pernah dicatat.
"""
from __future__ import annotations

import logging
import math
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import numpy as np

log = logging.getLogger("layanan-analisis.copernicus")

PRODUK_SWH = "WAVE_GLO_PHY_SWH_L3_NRT_014_001"
PRODUK_ANGIN = "WIND_GLO_PHY_L3_NRT_012_002"

# Registry produk (blueprint 03-sources/05). Dataset yang tidak lagi diperbarui
# tetap aman: hasilnya kosong dan dicatat sebagai tidak ada data.
DATASET_SWH = {
    "cmems_obs-wave_glo_phy-swh_nrt_s3a-l3_PT1S": "Sentinel-3A",
    "cmems_obs-wave_glo_phy-swh_nrt_s3b-l3_PT1S": "Sentinel-3B",
    "cmems_obs-wave_glo_phy-swh_nrt_s6a-l3_PT1S": "Sentinel-6A",
    "cmems_obs-wave_glo_phy-swh_nrt_j3-l3_PT1S": "Jason-3",
    "cmems_obs-wave_glo_phy-swh_nrt_c2-l3_PT1S": "CryoSat-2",
    "cmems_obs-wave_glo_phy-swh_nrt_al-l3_PT1S": "SARAL/AltiKa",
    "cmems_obs-wave_glo_phy-swh_nrt_cfo-l3_PT1S": "CFOSAT",
    "cmems_obs-wave_glo_phy-swh_nrt_h2b-l3_PT1S": "HY-2B",
    "cmems_obs-wave_glo_phy-swh_nrt_h2c-l3_PT1S": "HY-2C",
    "cmems_obs-wave_glo_phy-swh_nrt_swon-l3_PT1S": "SWOT nadir",
}
DATASET_ANGIN = {}
for _sat, _nama in [("metopb-ascat", "MetOp-B ASCAT"), ("metopc-ascat", "MetOp-C ASCAT"), ("hy2b-hscat", "HY-2B HSCAT"),
                    ("hy2c-hscat", "HY-2C HSCAT"), ("oceansat3-oscat", "Oceansat-3 OSCAT"), ("fy3e-windrad", "FY-3E WindRAD")]:
    # Dataset naik (asc) dan turun (des) hanya beda arah orbit; nama yang ditampilkan sama,
    # lintasannya dibedakan dari waktu lewat.
    for _arah in ("asc", "des"):
        DATASET_ANGIN[f"cmems_obs-wind_glo_phy_nrt_l3-{_sat}-{_arah}-0.25deg_P1D-i"] = _nama

# Arti bit wvc_quality_flag diambil dari atribut produk saat runtime. Bit yang
# menyatakan nilai angin tidak dapat dipakai -> FAIL; keadaan yang perlu
# diwaspadai tetapi nilai tetap valid -> WARN.
FLAG_GAGAL = {"distance_to_gmf_too_large", "wind_inversion_not_successful", "variational_quality_control_fails",
              "knmi_quality_control_fails", "not_usable_for_visualisation", "product_monitoring_not_used"}
FLAG_WASPADA = {"rain_detected", "small_wind_less_than_or_equal_to_3_m_s", "large_wind_greater_than_30_m_s",
                "some_portion_of_wvc_is_over_ice", "some_portion_of_wvc_is_over_land", "data_are_redundant",
                "no_meteorological_background_used"}

MAKS_THREAD = 8


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")


def _kotak(lat: float, lon: float, radius_km: float):
    dlat = radius_km / 111.0 * 1.05
    dlon = radius_km / (111.0 * max(math.cos(math.radians(lat)), 0.05)) * 1.05
    return max(lat - dlat, -90), min(lat + dlat, 90), lon - dlon, lon + dlon


def _jarak_km(lat1, lon1, lat2, lon2):
    r = 6371.0088
    p1, p2 = np.radians(lat1), np.radians(lat2)
    dp = p2 - p1
    dl = np.radians(lon2 - lon1)
    h = np.sin(dp / 2) ** 2 + np.cos(p1) * np.cos(p2) * np.sin(dl / 2) ** 2
    return 2 * r * np.arcsin(np.sqrt(h))


def _swh(dataset_id: str, nama: str, q: dict) -> dict:
    import copernicusmarine as cm
    lat_min, lat_max, lon_min, lon_max = _kotak(q["lat"], q["lon"], q["radiusKm"])
    df = cm.read_dataframe(
        dataset_id=dataset_id, variables=["VAVH", "WIND_SPEED"],
        minimum_longitude=lon_min, maximum_longitude=lon_max, minimum_latitude=lat_min, maximum_latitude=lat_max,
        start_datetime=_iso(q["mulai"]), end_datetime=_iso(q["akhir"]), disable_progress_bar=True,
    )
    if df is None or df.empty:
        return {"dataset": dataset_id, "nama": nama, "jenisBukti": "SWATH_OBSERVATION", "rekaman": []}
    pivot = df.pivot_table(index=["time", "latitude", "longitude"], columns="variable", values="value", aggfunc="first").reset_index()
    jarak = _jarak_km(q["lat"], q["lon"], pivot["latitude"].to_numpy(), pivot["longitude"].to_numpy())
    rek = []
    for (_, b), d in zip(pivot.iterrows(), jarak):
        if d > q["radiusKm"]:
            continue
        swh = b.get("VAVH")
        ws = b.get("WIND_SPEED")
        swh = None if swh is None or not np.isfinite(swh) else round(float(swh), 3)
        ws = None if ws is None or not np.isfinite(ws) else round(float(ws), 2)
        rek.append({
            "platformId": dataset_id, "platformNama": f"{nama} (SWH)", "waktuUtc": str(b["time"]).replace("Z", "") + "Z",
            "latitude": float(b["latitude"]), "longitude": float(b["longitude"]),
            "nilai": {"wave_height": swh, "wind_speed": ws},
            "qc": {"wave_height": "UNKNOWN" if swh is not None else "MISSING",
                   "wind_speed": "UNKNOWN" if ws is not None else "MISSING"},
            "flagSumber": {"jenisBukti": "SWATH_OBSERVATION"},
        })
    return {"dataset": dataset_id, "nama": nama, "jenisBukti": "SWATH_OBSERVATION", "rekaman": rek}


def _status_flag(flag, arti: list[tuple[str, int]]) -> str:
    if flag is None or not np.isfinite(flag):
        return "UNKNOWN"
    f = int(flag)
    aktif = {nama for nama, mask in arti if f & mask}
    if aktif & FLAG_GAGAL:
        return "FAIL"
    if aktif & FLAG_WASPADA:
        return "WARN"
    return "PASS"


def _angin(dataset_id: str, nama: str, q: dict) -> dict:
    import copernicusmarine as cm
    lat_min, lat_max, lon_min, lon_max = _kotak(q["lat"], q["lon"], q["radiusKm"])
    hari_awal = q["mulai"].replace(hour=0, minute=0, second=0, microsecond=0)
    ds = cm.open_dataset(
        dataset_id=dataset_id, variables=["wind_speed", "wind_to_dir", "measurement_time", "wvc_quality_flag"],
        minimum_longitude=lon_min, maximum_longitude=lon_max, minimum_latitude=lat_min, maximum_latitude=lat_max,
        start_datetime=_iso(hari_awal), end_datetime=_iso(q["akhir"]),
    )
    ds = ds.load()
    q_attr = ds["wvc_quality_flag"].attrs
    masks = [int(x) for x in str(q_attr.get("flag_masks", "[]")).strip("[]").replace(",", " ").split()]
    arti = list(zip(str(q_attr.get("flag_meanings", "")).split(), masks))
    mulai = np.datetime64(q["mulai"].astimezone(timezone.utc).replace(tzinfo=None))
    akhir = np.datetime64(q["akhir"].astimezone(timezone.utc).replace(tzinfo=None))
    lat2d, lon2d = np.meshgrid(ds["latitude"].values, ds["longitude"].values, indexing="ij")
    jarak = _jarak_km(q["lat"], q["lon"], lat2d, lon2d)
    rek = []
    for it in range(ds.sizes["time"]):
        ws = ds["wind_speed"].isel(time=it).values
        wd = ds["wind_to_dir"].isel(time=it).values
        mt = ds["measurement_time"].isel(time=it).values
        fl = ds["wvc_quality_flag"].isel(time=it).values
        ok = np.isfinite(ws) & ~np.isnat(mt) & (mt >= mulai) & (mt <= akhir) & (jarak <= q["radiusKm"])
        for i, j in zip(*np.nonzero(ok)):
            arah_to = float(wd[i, j]) if np.isfinite(wd[i, j]) else None
            status = _status_flag(fl[i, j], arti)
            rek.append({
                "platformId": dataset_id, "platformNama": nama,
                "waktuUtc": np.datetime_as_string(mt[i, j], unit="s") + "Z",
                "latitude": float(lat2d[i, j]), "longitude": float(lon2d[i, j]),
                # Produk memakai konvensi TO; proyek menyimpan arah angin sebagai FROM.
                "nilai": {"wind_speed": round(float(ws[i, j]), 2),
                          "wind_direction": None if arah_to is None else round((arah_to + 180) % 360, 1)},
                "qc": {"wind_speed": status, "wind_direction": status if arah_to is not None else "MISSING"},
                "flagSumber": {"wvc_quality_flag": None if not np.isfinite(fl[i, j]) else int(fl[i, j]),
                               "jenisBukti": "GRID_PRODUCT", "arahTOAsli": arah_to},
            })
    return {"dataset": dataset_id, "nama": nama, "jenisBukti": "GRID_PRODUCT", "rekaman": rek}


def ambil(payload: dict) -> dict:
    """Mengambil SWH dan angin satelit di sekitar kejadian dari semua dataset terdaftar."""
    q = {
        "lat": float(payload["latitude"]), "lon": float(payload["longitude"]), "radiusKm": float(payload["radiusKm"]),
        "mulai": datetime.fromisoformat(payload["mulaiUtc"].replace("Z", "+00:00")),
        "akhir": datetime.fromisoformat(payload["akhirUtc"].replace("Z", "+00:00")),
    }
    if q["akhir"] - q["mulai"] > timedelta(days=4):
        raise ValueError("Jendela terlalu panjang untuk pengambilan satelit")
    tugas = [(_swh, d, n) for d, n in DATASET_SWH.items()] + [(_angin, d, n) for d, n in DATASET_ANGIN.items()]
    hasil_dataset = []
    rekaman = []

    def jalankan(t):
        fungsi, ds_id, nama = t
        try:
            h = fungsi(ds_id, nama, q)
            return {**h, "status": "SUCCESS" if h["rekaman"] else "NO_DATA", "pesan": ""}
        except Exception as e:  # noqa: BLE001 - satu dataset gagal tidak menggagalkan yang lain
            pesan = type(e).__name__
            teks = str(e).lower()
            # Dataset NRT tertinggal 1-3 hari atau sudah berhenti: bukan galat, hanya belum/tidak ada data.
            if pesan == "CoordinatesOutOfDatasetBounds":
                return {"dataset": ds_id, "nama": nama, "rekaman": [], "status": "NO_DATA", "pesan": "Di luar cakupan waktu dataset"}
            if "credential" in teks or "unauthor" in teks or "401" in teks:
                pesan = "Kredensial Copernicus ditolak"
            elif "out of" in teks or "not available" in teks or "outside" in teks:
                return {"dataset": ds_id, "nama": nama, "rekaman": [], "status": "NO_DATA", "pesan": "Di luar cakupan waktu dataset"}
            log.warning("Copernicus %s gagal: %s", ds_id, type(e).__name__)
            return {"dataset": ds_id, "nama": nama, "rekaman": [], "status": "ERROR", "pesan": pesan}

    with ThreadPoolExecutor(MAKS_THREAD) as ex:
        for h in ex.map(jalankan, tugas):
            rekaman.extend(h.pop("rekaman"))
            h["jumlah"] = sum(1 for r in rekaman if r["platformId"] == h["dataset"])
            hasil_dataset.append(h)
    return {"rekaman": rekaman, "dataset": hasil_dataset, "produk": [PRODUK_SWH, PRODUK_ANGIN]}
