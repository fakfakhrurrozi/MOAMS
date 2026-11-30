"""Aturan zona waktu, unit, dan format yang sama dengan shared/insiden.ts di MOAMS."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

ZONA = {
    "Asia/Jakarta": ("WIB", 7),
    "Asia/Makassar": ("WITA", 8),
    "Asia/Jayapura": ("WIT", 9),
    "UTC": ("UTC", 0),
}
MS_KE_KNOT = 1.9438444924406
BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]
MATA_ANGIN = ["U", "UTL", "TL", "TTL", "T", "TTg", "Tg", "STg", "S", "SBD", "BD", "BBD", "B", "BBL", "BL", "UBL"]

VARIABEL = {
    "wind_speed": {"nama": "Kecepatan angin", "unit": "m/s"},
    "wind_direction": {"nama": "Arah angin (FROM)", "unit": "°"},
    "wind_gust": {"nama": "Angin maksimum 1 jam", "unit": "m/s"},
    "wave_height": {"nama": "Tinggi gelombang signifikan", "unit": "m"},
    "rain_intensity": {"nama": "Intensitas hujan", "unit": "unit sumber"},
    "water_level": {"nama": "Water level", "unit": "m; datum sumber belum dikonfirmasi"},
    "sea_temperature": {"nama": "Suhu permukaan laut", "unit": "°C"},
    "air_pressure": {"nama": "Tekanan udara", "unit": "hPa"},
}
ANGIN = {"wind_speed", "wind_gust"}

LABEL_STATUS_SUMBER = {
    "PENDING": "Menunggu", "RUNNING": "Berjalan", "SUCCESS": "Berhasil", "PARTIAL": "Sebagian",
    "NO_DATA": "Tidak ada data", "UNAVAILABLE": "Sumber tidak dapat diakses", "ERROR": "Gagal", "SKIPPED": "Dilewati",
}
LABEL_STATUS_RUN = {"QUEUED": "Antre", "RUNNING": "Berjalan", "PARTIAL": "Selesai sebagian", "SUCCEEDED": "Selesai", "FAILED": "Gagal"}
LABEL_STATUS_LAPORAN = {"DRAFT": "DRAFT", "IN_REVIEW": "DITINJAU", "FINAL": "FINAL"}


def zona(nama: str) -> tuple[str, int]:
    return ZONA.get(nama, ("UTC", 0))


def parse_utc(iso: str | None) -> datetime | None:
    if not iso:
        return None
    return datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(timezone.utc)


def ke_zona(dt: datetime, nama_zona: str) -> datetime:
    """Datetime naif pada zona tampilan (untuk sumbu grafik)."""
    _, offset = zona(nama_zona)
    return (dt + timedelta(hours=offset)).replace(tzinfo=None)


def fmt_waktu(iso: str | None, nama_zona: str, tanpa_zona: bool = False) -> str:
    dt = parse_utc(iso)
    if dt is None:
        return "-"
    singkat, _ = zona(nama_zona)
    d = ke_zona(dt, nama_zona)
    teks = f"{d.day} {BULAN[d.month - 1]} {d.year} {d:%H:%M}"
    return teks if tanpa_zona else f"{teks} {singkat}"


def fmt_angka(nilai, desimal: int = 1, kosong: str = "-") -> str:
    if nilai is None:
        return kosong
    return f"{nilai:,.{desimal}f}".replace(",", "#").replace(".", ",").replace("#", ".")


def angin(nilai_ms, unit: str):
    if nilai_ms is None:
        return None
    return nilai_ms * MS_KE_KNOT if unit == "knot" else nilai_ms


def label_unit_angin(unit: str) -> str:
    return "knot" if unit == "knot" else "m/s"


def unit_variabel(kode: str, unit_angin: str) -> str:
    return label_unit_angin(unit_angin) if kode in ANGIN else VARIABEL.get(kode, {}).get("unit", "")


def nilai_tampil(kode: str, nilai, unit_angin: str):
    return angin(nilai, unit_angin) if kode in ANGIN else nilai


def mata_angin(derajat) -> str:
    if derajat is None:
        return "-"
    return MATA_ANGIN[round((derajat % 360) / 22.5) % 16]


def fmt_koordinat(lat: float, lon: float) -> str:
    def dms(v: float, pos: str, neg: str) -> str:
        arah = pos if v >= 0 else neg
        v = abs(v)
        d = int(v)
        m_float = (v - d) * 60
        m = int(m_float)
        s = (m_float - m) * 60
        return f"{d}°{m:02d}'{s:05.2f}\" {arah}".replace(".", ",")
    return f"{dms(lat, 'LU', 'LS')}  {dms(lon, 'BT', 'BB')}  ({lat:.5f}, {lon:.5f})"


def fmt_selisih(menit) -> str:
    if menit is None:
        return "-"
    tanda = "+" if menit > 0 else "−" if menit < 0 else "±"
    m = abs(int(menit))
    return f"{tanda}{m // 60} j {m % 60:02d} m" if m >= 60 else f"{tanda}{m} m"
