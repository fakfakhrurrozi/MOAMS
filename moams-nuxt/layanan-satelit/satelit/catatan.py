"""Log run `runs/<YYYY-MM>.jsonl` (PRD 05 §8) dan logging JSON yang disaring (PL-26)."""
from __future__ import annotations

import json
import logging
import os
import re
import sys
from datetime import datetime, timezone

from . import lokasi
from .jenis import HasilRun

_POLA_RAHASIA = re.compile(r"(PASSWORD|KEY|SECRET|TOKEN)$", re.I)


def _nilai_rahasia() -> list[str]:
    return [v for k, v in os.environ.items() if _POLA_RAHASIA.search(k) and v and len(v) >= 4]


def saring(teks: str | None) -> str | None:
    if not teks:
        return teks
    for rahasia in _nilai_rahasia():
        teks = teks.replace(rahasia, "***")
    return teks


class _FormatJson(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        isi = {
            "waktu": datetime.fromtimestamp(record.created, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "level": record.levelname,
            "logger": record.name,
            "pesan": saring(record.getMessage()),
        }
        for kunci in ("produk", "job", "run_id"):
            if hasattr(record, kunci):
                isi[kunci] = getattr(record, kunci)
        if record.exc_info:
            isi["traceback"] = saring(self.formatException(record.exc_info))
        return json.dumps(isi, ensure_ascii=False)


def atur_logging() -> None:
    akar = logging.getLogger()
    if any(getattr(h, "_satelit", False) for h in akar.handlers):
        return
    h = logging.StreamHandler(sys.stderr)
    h.setFormatter(_FormatJson())
    h._satelit = True  # type: ignore[attr-defined]
    akar.addHandler(h)
    akar.setLevel(os.environ.get("SATELIT_LOG_LEVEL", "INFO"))
    for berisik in ("matplotlib", "PIL", "fiona", "urllib3", "copernicusmarine", "botocore", "h5py", "cdsapi", "ecmwf"):
        logging.getLogger(berisik).setLevel(logging.WARNING)
    # Toolbox Copernicus punya handler sendiri; jangan dicetak dua kali lewat root.
    logging.getLogger("copernicusmarine").propagate = False


def tulis_run(hasil: HasilRun) -> None:
    hasil.pesan = saring(hasil.pesan)
    bulan = hasil.mulai[:7]
    path = lokasi.runs_dir() / f"{bulan}.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "a", encoding="utf-8") as f:
        f.write(json.dumps(hasil.ke_dict(), ensure_ascii=False) + "\n")


def baca_run(batas: int = 200) -> list[dict]:
    """Baris run terbaru lebih dulu."""
    baris: list[dict] = []
    for path in sorted(lokasi.runs_dir().glob("*.jsonl"), reverse=True):
        for line in reversed(path.read_text(encoding="utf-8").splitlines()):
            try:
                baris.append(json.loads(line))
            except json.JSONDecodeError:
                continue
            if len(baris) >= batas:
                return baris
    return baris


def run_terakhir_per_produk() -> dict[str, dict]:
    """Run yang menentukan status produk: run harian terakhir, kecuali run bulanan
    terakhir gagal (keduanya dilihat terpisah agar yang satu tidak menutupi yang lain)."""
    terakhir: dict[tuple[str, str], dict] = {}
    for r in baca_run(1000):
        kunci = (r.get("produk"), r.get("job"))
        if r.get("job") in ("harian", "bulanan") and kunci not in terakhir:
            terakhir[kunci] = r
    hasil: dict[str, dict] = {}
    for (produk, job), r in terakhir.items():
        lain = hasil.get(produk)
        if lain is None or r.get("hasil") == "gagal" and lain.get("hasil") != "gagal" or (job == "harian" and lain.get("job") == "bulanan" and lain.get("hasil") != "gagal"):
            hasil[produk] = r
    return hasil


def sukses_terakhir_per_produk() -> dict[str, str]:
    hasil: dict[str, str] = {}
    for r in baca_run(2000):
        if r.get("hasil") in ("sukses", "tanpa_perubahan", "sebagian") and r.get("produk") not in hasil:
            hasil[r["produk"]] = r.get("selesai") or r.get("mulai")
    return hasil
