"""Lock global untuk job berat (PL-23).

Berkas lock dibuat dengan O_EXCL dan berisi pid + waktu. Lock dianggap basi
bila prosesnya sudah tidak ada atau umurnya melebihi 6 jam, sehingga job yang
mati di tengah jalan tidak mengunci selamanya.
"""
from __future__ import annotations

import json
import os
import time
from contextlib import contextmanager
from pathlib import Path

from . import lokasi

UMUR_BASI_DETIK = 6 * 3600


class LockDipakai(RuntimeError):
    def __init__(self, info: dict):
        super().__init__(f"Job {info.get('job', '?')} sedang berjalan")
        self.info = info


def _path() -> Path:
    return lokasi.akar() / ".lock-job"


def _proses_hidup(pid: int) -> bool:
    if pid <= 0:
        return False
    if os.name == "nt":
        import ctypes
        h = ctypes.windll.kernel32.OpenProcess(0x1000, False, pid)  # QUERY_LIMITED_INFORMATION
        if not h:
            return False
        ctypes.windll.kernel32.CloseHandle(h)
        return True
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def baca_info() -> dict | None:
    try:
        return json.loads(_path().read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return None


def _basi(info: dict | None) -> bool:
    if info is None:
        return True
    if time.time() - float(info.get("waktu", 0)) > UMUR_BASI_DETIK:
        return True
    return not _proses_hidup(int(info.get("pid", 0)))


@contextmanager
def kunci_job(job: str, run_id: str):
    path = _path()
    path.parent.mkdir(parents=True, exist_ok=True)
    info = {"pid": os.getpid(), "waktu": time.time(), "job": job, "run_id": run_id}
    for _ in range(2):
        try:
            fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            break
        except FileExistsError:
            lama = baca_info()
            if _basi(lama):
                path.unlink(missing_ok=True)
                continue
            raise LockDipakai(lama or {})
    else:
        raise LockDipakai(baca_info() or {})
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(info, f)
        yield
    finally:
        path.unlink(missing_ok=True)
