"""Nilai placeholder Template_Analysis.docx dan narasi bawaan per bagian.

Narasi hanya menyatakan apa yang terukur (blueprint 07-reporting): siapa
referensinya, jaraknya, nilai angin, kisaran per kapal/stasiun, dan tren (hanya
bila datanya cukup) menurut aturan yang dituliskan. Analis dapat mengubah semuanya
di website sebelum DOCX dibuat.
"""
from __future__ import annotations

import math
import re
from datetime import timedelta

from waktu_unit import MS_KE_KNOT, fmt_waktu, ke_zona, parse_utc, zona

LAYAK = {"PASS", "WARN", "UNKNOWN"}
KM_PER_NM = 1.852
NAMA_ARAH = ["Utara", "Utara-Timur Laut", "Timur Laut", "Timur-Timur Laut", "Timur", "Timur-Tenggara", "Tenggara",
             "Selatan-Tenggara", "Selatan", "Selatan-Barat Daya", "Barat Daya", "Barat-Barat Daya", "Barat",
             "Barat-Barat Laut", "Barat Laut", "Utara-Barat Laut"]
SINGKAT_ARAH = ["U", "UTL", "TL", "TTL", "T", "TTg", "Tg", "STg", "S", "SBD", "BD", "BBD", "B", "BBL", "BL", "UBL"]
BULAN_PANJANG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober",
                 "November", "Desember"]
# Batas atas kecepatan (knot) skala Beaufort 0..11; di atasnya 12.
BEAUFORT = [1, 4, 7, 11, 17, 22, 28, 34, 41, 48, 56, 64]
TENANG_KNOT = 1.0


def arah_idx(deg: float) -> int:
    return round((deg % 360) / 22.5) % 16


def nama_arah(deg) -> str:
    return "-" if deg is None else NAMA_ARAH[arah_idx(deg)]


def singkat_arah(deg) -> str:
    return "-" if deg is None else SINGKAT_ARAH[arah_idx(deg)]


def beaufort(knot) -> int | None:
    if knot is None:
        return None
    for i, batas in enumerate(BEAUFORT):
        if knot < batas:
            return i
    return 12


def bearing(lat1, lon1, lat2, lon2) -> float:
    """Arah dari titik 1 ke titik 2, derajat dari utara."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360) % 360


def angka(v, d=1) -> str:
    if v is None:
        return "-"
    return f"{v:,.{d}f}".replace(",", "#").replace(".", ",").replace("#", ".")


def tanggal_panjang(iso: str, nama_zona: str) -> str:
    d = ke_zona(parse_utc(iso), nama_zona)
    return f"{d.day} {BULAN_PANJANG[d.month - 1]} {d.year}"


def jam(iso: str, nama_zona: str) -> str:
    return ke_zona(parse_utc(iso), nama_zona).strftime("%H.%M")


def dms(v: float, pos: str, neg: str) -> str:
    # Dibulatkan dalam persepuluhan detik dahulu supaya tidak muncul 60,0".
    total = round(abs(v) * 36000)
    d, sisa = divmod(total, 36000)
    m, s10 = divmod(sisa, 600)
    return f"{d}°{m:02d}'{s10 / 10:04.1f}\" {pos if v >= 0 else neg}".replace(".", ",")


MIN_TITIK_TREN = 2


def tren(nilai: list[tuple], mulai: str, akhir_jendela: str) -> str | None:
    """Membandingkan rata-rata sepertiga awal dan akhir jendela (menurut waktu); beda > 20% disebut menguat/melemah.

    None bila data tidak cukup untuk menilai tren: sepertiga awal atau akhir jendela
    berisi kurang dari dua pengamatan. Narasi lalu tidak menyebut tren sama sekali.
    """
    t0, t1 = parse_utc(mulai), parse_utc(akhir_jendela)
    sepertiga = (t1 - t0) / 3
    awal_v = [v for t, v in nilai if parse_utc(t) <= t0 + sepertiga]
    akhir_v = [v for t, v in nilai if parse_utc(t) >= t1 - sepertiga]
    if len(awal_v) < MIN_TITIK_TREN or len(akhir_v) < MIN_TITIK_TREN:
        return None
    awal = sum(awal_v) / len(awal_v)
    akhir = sum(akhir_v) / len(akhir_v)
    if awal <= 0.5 and akhir <= 0.5:
        return "relatif stabil"
    beda = (akhir - awal) / max(awal, 0.5)
    return "menguat" if beda > 0.2 else "melemah" if beda < -0.2 else "relatif stabil"


# Sejak November 2026 seluruh stasiun disebut MAWS; dulu yang berkode AWSM- bersumber AWS_MARITIM.
# Hasil run lama masih memisahkan keduanya, jadi MAWS juga membaca sumber AWS_MARITIM.
SUMBER_GABUNGAN = {"MAWS": ("MAWS", "AWS_MARITIM")}


def _platform(hasil: dict, sumber: str) -> list[dict]:
    keluar = []
    for kode in SUMBER_GABUNGAN.get(sumber, (sumber,)):
        s = next((x for x in hasil.get("sumber", []) if x["sumber"] == kode), None)
        if s:
            keluar += [{**p, "_sumber": kode} for p in s.get("platform", [])]
    return keluar


def _label_stasiun(p: dict) -> tuple[str, str]:
    """(jaringan, nama tampilan) stasiun sumber MAWS.

    Semua stasiun disebut MAWS; pembedanya hanya kode aset (MAWS-### atau AWSM-###),
    yang ikut dicantumkan karena dua stasiun bisa bernama sama (mis. MAWS Ambon).
    """
    jaringan = p.get("jaringan") or ("AWSM" if p.get("_sumber") == "AWS_MARITIM" else "MAWS")
    nama = re.sub(r"^AWS(\s+Maritim)?\s+", "MAWS ", p["nama"].strip(), flags=re.I)
    if not re.match(r"^MAWS\b", nama, re.I):
        nama = f"MAWS {nama}"
    kode = p.get("kodeAset")
    if kode and kode not in nama:
        nama = f"{nama} ({kode})"
    return jaringan, nama


def _dengan_kode(r: dict) -> str:
    """Nama platform plus kode aset, bila kodenya belum tercantum di nama."""
    kode = r.get("kodeAset")
    return r["nama"] + (f" ({kode})" if kode and kode not in r["nama"] else "")


def _rekaman(hasil: dict, sumber: str, pid: str) -> list[dict]:
    return sorted((r for r in hasil.get("rekaman", []) if r["sumber"] == sumber and r["platformId"] == pid),
                  key=lambda r: r["waktuUtc"])


def angin_layak(rek: list[dict], kode: str = "wind_speed") -> list[dict]:
    return [r for r in rek if r["nilai"].get(kode) is not None and r["qc"].get(kode) in LAYAK]


def _terdekat_waktu(rek: list[dict]) -> dict | None:
    return min(rek, key=lambda r: abs(r["selisihMenit"]), default=None)


def ringkas_referensi(kasus: dict, hasil: dict, sumber: str, kode_angin: str = "wind_speed") -> list[dict]:
    """Platform berurut dari yang terdekat, dengan pengamatan angin terdekat waktu kejadian."""
    lat0, lon0 = kasus["latitude"], kasus["longitude"]
    keluar = []
    for p in _platform(hasil, sumber):
        rek = _rekaman(hasil, p.get("_sumber", sumber), p["id"])
        kode = kode_angin
        jaringan, nama = None, p["nama"]
        if sumber == "MAWS":
            # Stasiun MAWS berkode MAWS- memakai angin rata-rata; yang berkode AWSM- hanya punya angin maksimum per jam.
            jaringan, nama = _label_stasiun(p)
            kode = "wind_speed" if angin_layak(rek, "wind_speed") else "wind_gust"
        layak = angin_layak(rek, kode)
        t = _terdekat_waktu(layak)
        if t is None:
            continue
        knot = t["nilai"][kode] * MS_KE_KNOT
        arah_ok = t["nilai"].get("wind_direction") is not None and t["qc"].get("wind_direction") in LAYAK
        keluar.append({
            "id": p["id"], "nama": nama, "kode": kode, "jaringan": jaringan, "kodeAset": p.get("kodeAset"),
            "rekaman": rek, "layak": layak, "obs": t,
            # Jarak pada pengamatan yang dipakai; untuk kapal posisinya ikut waktu itu.
            "jarakKm": t["jarakKm"], "arahDariKejadian": bearing(lat0, lon0, t["latitude"], t["longitude"]),
            "ms": t["nilai"][kode], "knot": knot,
            "arahDeg": t["nilai"]["wind_direction"] if arah_ok else None,
        })
    return sorted(keluar, key=lambda x: x["jarakKm"])


MAKS_PILIHAN = 5
JUMLAH_BAWAAN = {"VAWS": 2, "MAWS": 3}


def pilihan_analis(kasus: dict, kunci: str) -> list[str] | None:
    """Pilihan analis untuk satu kelompok: None = belum memilih (pakai bawaan), list kosong = sengaja tidak memilih."""
    semua = kasus.get("_pilihan") or {}
    kunci_lama = [kunci] + (["AWS_MARITIM"] if kunci == "MAWS" else [])  # draft sebelum penggabungan
    if not any(isinstance(semua.get(k), list) for k in kunci_lama):
        return None
    return [x for k in kunci_lama for x in (semua.get(k) or [])]


def tidak_dipilih(kasus: dict, kunci: str) -> bool:
    return pilihan_analis(kasus, kunci) == []


def pilih_referensi(kasus: dict, hasil: dict, sumber: str, kode_angin: str = "wind_speed") -> list[dict]:
    """Platform yang diplot dan dinarasikan.

    Bila analis memilih di website (kasus["_pilihan"][sumber]), pilihan itu
    dipakai (urut jarak, maks. 5); pilihan kosong berarti sumber ini tidak dipakai.
    Bila belum memilih, yang terdekat: 2 kapal VAWS, 3 stasiun MAWS (kode MAWS- maupun AWSM-).
    """
    semua = ringkas_referensi(kasus, hasil, sumber, kode_angin)
    pilihan = pilihan_analis(kasus, sumber)
    if pilihan is not None:
        if not pilihan:
            return []
        dipilih = [r for r in semua if r["id"] in set(pilihan)]
        if dipilih:
            return dipilih[:MAKS_PILIHAN]
    return semua[:JUMLAH_BAWAAN.get(sumber, 3)]


# ---------------------------------------------------------------- Lintasan satelit
# Satelit tidak dilacak dari orbitnya: lintasan dibentuk dari sampel yang benar-benar
# terekam. Sampel satu dataset yang berselang <= 30 menit dianggap satu lintasan,
# sehingga satelit yang lewat dua kali (naik dan turun) menjadi dua lintasan.
JEDA_LINTASAN_MENIT = 30
MAKS_LINTASAN = 3


def lintasan_satelit(hasil: dict, jenis: str) -> list[dict]:
    """Lintasan SWH ("SAT_SWH") atau angin scatterometer ("SAT_ANGIN"), terurut dari yang paling relevan.

    Urutan: selisih waktu terhadap kejadian (dibulatkan per jam), lalu jarak sampel terdekat.
    """
    rek = [r for r in hasil.get("rekaman", []) if r["sumber"] == "COPERNICUS_L3"]
    if jenis == "SAT_SWH":
        rek = [r for r in rek if r["nilai"].get("wave_height") is not None]
    else:
        rek = [r for r in rek if (r.get("flagSumber") or {}).get("jenisBukti") == "GRID_PRODUCT"
               and r["nilai"].get("wind_speed") is not None and r["qc"].get("wind_speed") in LAYAK]
    per_dataset: dict[str, list] = {}
    for r in sorted(rek, key=lambda x: x["waktuUtc"]):
        per_dataset.setdefault(r["platformId"], []).append(r)
    keluar = []
    for pid, daftar in per_dataset.items():
        kelompok = [[daftar[0]]]
        for r in daftar[1:]:
            if (parse_utc(r["waktuUtc"]) - parse_utc(kelompok[-1][-1]["waktuUtc"])).total_seconds() > JEDA_LINTASAN_MENIT * 60:
                kelompok.append([])
            kelompok[-1].append(r)
        for g in kelompok:
            t = min(g, key=lambda x: x["jarakKm"])
            keluar.append({
                "id": f"{pid}@{g[0]['waktuUtc'][:16]}", "dataset": pid,
                "nama": re.sub(r" \((SWH|naik|turun)\)$", "", g[0]["platformNama"]), "rekaman": g, "terdekat": t,
                "mulai": g[0]["waktuUtc"], "akhir": g[-1]["waktuUtc"],
                "jarakKm": t["jarakKm"], "selisihMenit": t["selisihMenit"],
            })
    return sorted(keluar, key=lambda x: (round(abs(x["selisihMenit"]) / 60), x["jarakKm"]))


def pilih_lintasan(kasus: dict, hasil: dict, jenis: str) -> list[dict]:
    """Lintasan yang diplot dan dinarasikan: pilihan analis (maks. 3) atau satu lintasan teratas."""
    semua = lintasan_satelit(hasil, jenis)
    pilihan = pilihan_analis(kasus, jenis)
    if pilihan is not None:
        if not pilihan:
            return []  # analis sengaja tidak memakai lintasan satelit jenis ini
        dipilih = [x for x in semua if x["id"] in set(pilihan)]
        if dipilih:
            return sorted(dipilih, key=lambda x: x["mulai"])[:MAKS_LINTASAN]
    return semua[:1]


def _satelit_kosong(kasus: dict, hasil: dict, jenis: str, nama: str, f: dict) -> str:
    radius = f"{kasus['radiusKm']:g}"
    ada = lintasan_satelit(hasil, jenis)
    if ada and tidak_dipilih(kasus, jenis):
        return (f"Lintasan {nama} yang teramati dalam radius {radius} km dinilai analis tidak representatif untuk kondisi "
                "di sekitar lokasi kejadian, sehingga tidak digunakan dalam laporan ini.")
    return (f"Tidak terdapat lintasan {nama} yang teramati dalam radius {radius} km dari lokasi kejadian selama jendela "
            f"analisis ({f['T_Start']} s.d. {f['T_End']} {f['TZ']}).")


def kalimat_tanpa_data(kasus: dict, hasil: dict, sumber: str, label: str, satuan: str, data: str, f: dict) -> str:
    """Kalimat untuk bagian tanpa platform terpilih, dibedakan menurut penyebabnya.

    label: "MAWS"; satuan: "stasiun"/"kapal"; data: "data angin".
    """
    radius = f"{kasus['radiusKm']:g}"
    jendela = f"jendela analisis ({f['T_Start']} s.d. {f['T_End']} {f['TZ']})"
    info = next((x for x in hasil.get("sumber", []) if x["sumber"] == sumber), {})
    platform = _platform(hasil, sumber)
    layak = ringkas_referensi(kasus, hasil, sumber)
    if layak and tidak_dipilih(kasus, sumber):
        return (f"Tidak ada data observasi {label} yang representatif untuk menggambarkan kondisi di sekitar lokasi kejadian "
                f"kecelakaan kapal. Berdasarkan penilaian analis, {len(layak)} {satuan} {label} yang berada dalam radius "
                f"{radius} km tidak digunakan dalam laporan ini.")
    if info.get("status") in ("UNAVAILABLE", "ERROR") and not platform:
        return (f"Data {label} tidak dapat diambil saat analisis dijalankan karena sumber data tidak dapat dihubungi, "
                f"sehingga kondisi di sekitar lokasi kejadian dari {satuan} {label} belum dapat disertakan.")
    if platform:
        return (f"Terdapat {len(platform)} {satuan} {label} dalam radius {radius} km dari lokasi kejadian, tetapi tidak ada "
                f"{data} yang lolos kendali mutu selama {jendela}.")
    return f"Tidak terdapat observasi {label} dalam radius {radius} km dari lokasi kejadian selama {jendela}."


def kandidat(kasus: dict, hasil: dict) -> dict:
    """Daftar platform dan lintasan satelit yang dapat dipilih analis, dengan jarak dan waktunya."""
    keluar = {}
    if "COPERNICUS_L3" in kasus.get("sumber", []):
        zt = kasus["zonaTampilan"]
        tz, _ = zona(zt)
        for jenis in ("SAT_SWH", "SAT_ANGIN"):
            terpilih = {x["id"] for x in pilih_lintasan(kasus, hasil, jenis)}
            daftar = []
            for x in lintasan_satelit(hasil, jenis):
                t = x["terdekat"]
                nilai = (f"SWH {angka(t['nilai']['wave_height'], 2)} m" if jenis == "SAT_SWH"
                         else f"{angka(t['nilai']['wind_speed'] * MS_KE_KNOT)} knot")
                daftar.append({
                    "id": x["id"], "nama": x["nama"], "waktu": f"{ke_zona(parse_utc(t['waktuUtc']), zt):%d/%m/%Y %H:%M} {tz}",
                    "jarakKm": round(x["jarakKm"], 1), "selisihJam": round(x["selisihMenit"] / 60, 1),
                    "jumlah": len(x["rekaman"]), "nilai": nilai, "terpilih": x["id"] in terpilih,
                })
            keluar[jenis] = daftar
    for sumber in SUMBER_HF:
        if sumber not in kasus.get("sumber", []):
            continue
        terpilih = {x["p"]["id"] for x in pilih_radar(kasus, hasil, sumber)}
        daftar = []
        for x in radar_layak(hasil, sumber):
            d = _terdekat_waktu(x["arus"])
            arah = d["nilai"].get("current_direction")
            daftar.append({
                "id": x["p"]["id"], "nama": x["p"]["nama"], "jarakKm": round(x["jarakKm"], 1), "jumlah": len(x["arus"]),
                "nilai": f"arus {angka(d['nilai']['current_speed'], 2)} m/s"
                         + (f" menuju {singkat_arah(arah)}" if arah is not None else "") + " terdekat waktu kejadian",
                "terpilih": x["p"]["id"] in terpilih,
            })
        keluar[sumber] = daftar
    for sumber in ("VAWS", "MAWS"):
        terpilih = {r["id"] for r in pilih_referensi(kasus, hasil, sumber)}
        keluar[sumber] = [{
            "id": r["id"], "jarakKm": round(r["jarakKm"], 1), "knot": round(r["knot"], 1),
            "nama": _dengan_kode(r) + (" · angin maks/jam" if r.get("kode") == "wind_gust" else ""),
            "jumlah": len(r["layak"]), "terpilih": r["id"] in terpilih,
        } for r in ringkas_referensi(kasus, hasil, sumber)]
    return keluar


def _kalimat_angin(r: dict) -> str:
    if r["knot"] < TENANG_KNOT:
        return "hampir tidak berangin (kurang dari 1 knot)"
    arah = (f" dari {r['arahNama']} ({r['arahSingkat']}, {angka(r['arahDeg'], 0)}°)" if r["arahDeg"] is not None else "")
    return f"angin {angka(r['knot'])} knot ({angka(r['ms'])} m/s){arah}"


def _lengkapi(r: dict):
    r["arahNama"] = nama_arah(r["arahDeg"])
    r["arahSingkat"] = singkat_arah(r["arahDeg"])
    r["posisiNama"] = nama_arah(r["arahDariKejadian"]).lower()
    r["nm"] = r["jarakKm"] / KM_PER_NM
    r["bf"] = beaufort(r["knot"])
    return r


def _kisaran(rek_layak: list[dict], kode: str, jendela: dict) -> dict | None:
    """Kecepatan minimum–maksimum satu platform, arah angin pada kecepatan maksimum, dan tren (bila dapat dinilai)."""
    if not rek_layak:
        return None
    nilai = [r["nilai"][kode] for r in rek_layak]
    puncak = max(rek_layak, key=lambda r: r["nilai"][kode])
    arah_ok = puncak["nilai"].get("wind_direction") is not None and puncak["qc"].get("wind_direction") in LAYAK
    return {
        "minMs": min(nilai), "maxMs": max(nilai), "minKt": min(nilai) * MS_KE_KNOT, "maxKt": max(nilai) * MS_KE_KNOT,
        "waktuMax": puncak["waktuUtc"], "arahMax": puncak["nilai"]["wind_direction"] if arah_ok else None,
        "tren": tren([(r["waktuUtc"], r["nilai"][kode]) for r in rek_layak],
                     jendela.get("mulaiUtc", rek_layak[0]["waktuUtc"]), jendela.get("akhirUtc", rek_layak[-1]["waktuUtc"])),
    }


def _kalimat_kisaran(nama: str, k: dict, zt: str, tz: str, jenis: str = "") -> str:
    """Satu butir per kapal/stasiun: kisaran kecepatan, arah pada kecepatan maksimum, dan tren bila ada."""
    arah = (f" dari {nama_arah(k['arahMax'])} ({singkat_arah(k['arahMax'])}, {angka(k['arahMax'], 0)}°)"
            if k["arahMax"] is not None else "")
    if angka(k["minKt"]) == angka(k["maxKt"]):  # satu pengamatan atau nilai tetap
        teks = (f"**{nama}**: kecepatan angin {angka(k['maxKt'])} knot ({angka(k['maxMs'])} m/s){jenis} "
                f"pada pukul {jam(k['waktuMax'], zt)} {tz}{arah}")
    else:
        teks = (f"**{nama}**: kecepatan angin {angka(k['minKt'])}–{angka(k['maxKt'])} knot ({angka(k['minMs'])}–{angka(k['maxMs'])} m/s)"
                f"{jenis}; kecepatan tertinggi {angka(k['maxKt'])} knot pada pukul {jam(k['waktuMax'], zt)} {tz}{arah}")
    if k["tren"]:
        teks += f", dengan tren {k['tren']}"
    return teks + "."


# ---------------------------------------------------------------- HF Radar
def _arus_layak(rek: list[dict]) -> list[dict]:
    return [r for r in rek if r["nilai"].get("current_speed") is not None and r["qc"].get("current_speed") in LAYAK]


# HF Radar Array (WERA) dan Monopoles (CODAR) adalah dua sumber terpisah di MOAMS.
# Radar X-Band (WaMoS) memakai narasi yang sama (arus permukaan grid), ditambah periode/arah gelombang.
SUMBER_HF = {"HF_RADAR_ARRAY": "HF Radar Array", "HF_RADAR_MONOPOLES": "HF Radar Monopoles", "XBAND": "Radar X-Band"}


def radar_layak(hasil: dict, sumber: str) -> list[dict]:
    """Radar dengan data arus lolos QC, urut jarak titik terdekat; tiap entri membawa rekaman layaknya."""
    keluar = []
    for p in _platform(hasil, sumber):
        rek = _rekaman(hasil, sumber, p["id"])
        arus = _arus_layak(rek)
        if arus:
            keluar.append({"p": p, "rek": rek, "arus": arus, "jarakKm": min(r["jarakKm"] for r in arus)})
    return sorted(keluar, key=lambda x: x["jarakKm"])


def pilih_radar(kasus: dict, hasil: dict, sumber: str) -> list[dict]:
    """Radar yang dinarasikan, diplot, dan masuk ringkasan. Bawaan: semua radar yang berdata (biasanya 1–2);
    pilihan analis dipakai bila ada; pilihan kosong berarti sumber ini tidak dipakai."""
    semua = radar_layak(hasil, sumber)
    pilihan = pilihan_analis(kasus, sumber)
    if pilihan is None:
        return semua[:MAKS_PILIHAN]
    return [x for x in semua if x["p"]["id"] in set(pilihan)][:MAKS_PILIHAN]


def narasi_hf(kasus: dict, hasil: dict, sumber: str, jendela: dict, zt: str, tz: str) -> list[str]:
    """Satu butir per radar: kisaran arus permukaan (arah TO), Hs bila ada, tren, dan arus terdekat waktu kejadian."""
    teks = []
    for x in pilih_radar(kasus, hasil, sumber):
        p, rek, arus = x["p"], x["rek"], x["arus"]
        hs = [r for r in rek if r["nilai"].get("wave_height") is not None and r["qc"].get("wave_height") in LAYAK]
        if not arus and not hs:
            continue
        bagian = []
        if arus:
            v = [r["nilai"]["current_speed"] for r in arus]
            puncak = max(arus, key=lambda r: r["nilai"]["current_speed"])
            arah = puncak["nilai"].get("current_direction")
            arah_teks = f" menuju {nama_arah(arah)} ({singkat_arah(arah)}, {angka(arah, 0)}°)" if arah is not None else ""
            if angka(min(v), 2) == angka(max(v), 2):
                bagian.append(f"kecepatan arus permukaan {angka(max(v), 2)} m/s ({angka(max(v) * MS_KE_KNOT)} knot) "
                              f"pada pukul {jam(puncak['waktuUtc'], zt)} {tz}{arah_teks}")
            else:
                bagian.append(f"kecepatan arus permukaan {angka(min(v), 2)}–{angka(max(v), 2)} m/s "
                              f"({angka(min(v) * MS_KE_KNOT)}–{angka(max(v) * MS_KE_KNOT)} knot); arus tertinggi "
                              f"{angka(max(v), 2)} m/s pada pukul {jam(puncak['waktuUtc'], zt)} {tz}{arah_teks}")
            t = tren([(r["waktuUtc"], r["nilai"]["current_speed"]) for r in arus],
                     jendela.get("mulaiUtc", arus[0]["waktuUtc"]), jendela.get("akhirUtc", arus[-1]["waktuUtc"]))
            if t:
                bagian[-1] += f", dengan tren {t}"
        if hs:
            h = [r["nilai"]["wave_height"] for r in hs]
            bagian.append(f"tinggi gelombang signifikan (Hs) {angka(min(h), 2)}–{angka(max(h), 2)} m" if angka(min(h), 2) != angka(max(h), 2)
                          else f"tinggi gelombang signifikan (Hs) {angka(max(h), 2)} m")
        if sumber == "XBAND":
            tp = [r["flagSumber"].get("periodeGelombangPuncakS") for r in arus]
            tp = [x for x in tp if x]
            if tp:
                bagian.append(f"periode puncak gelombang {angka(min(tp))}–{angka(max(tp))} detik" if angka(min(tp)) != angka(max(tp))
                              else f"periode puncak gelombang {angka(max(tp))} detik")
        butir = f"**{p['nama']}**: " + "; ".join(bagian) + "."
        if arus:
            d = _terdekat_waktu(arus)
            arah = d["nilai"].get("current_direction")
            butir += (f" Pada waktu terdekat kejadian (pukul {jam(d['waktuUtc'], zt)} {tz}), arus {angka(d['nilai']['current_speed'], 2)} m/s"
                      f"{f' menuju {nama_arah(arah)} ({angka(arah, 0)}°)' if arah is not None else ''} pada titik grid berjarak "
                      f"{angka(d['jarakKm'])} km dari lokasi kejadian")
            dp = d["flagSumber"].get("arahGelombangDariDeg") if sumber == "XBAND" else None
            butir += (f"; gelombang datang dari {nama_arah(dp)} ({angka(dp, 0)}°)." if dp is not None else ".")
        teks.append(butir)
    if teks and sumber == "XBAND":
        teks.append("Arah arus dinyatakan sebagai arah ke mana arus mengalir (TO), sedangkan arah gelombang menyatakan dari mana "
                    "gelombang datang. Nilai adalah median kotak analisis valid dalam 1 km dari kotak terdekat dengan lokasi "
                    "kejadian, satu berkas per jam. Cakupan Radar X-Band hanya sekitar 5 km dari radar dan nilainya belum "
                    "divalidasi dengan pengukuran langsung.")
    elif teks:
        teks.append("Arah arus dinyatakan sebagai arah ke mana arus mengalir (TO). Nilai adalah titik grid valid terdekat "
                    "dengan lokasi kejadian di dalam radius, satu berkas per jam.")
    elif radar_layak(hasil, sumber) and tidak_dipilih(kasus, sumber):
        n = len(radar_layak(hasil, sumber))
        teks.append(f"Tidak ada data observasi {SUMBER_HF[sumber]} yang representatif untuk menggambarkan kondisi di sekitar "
                    f"lokasi kejadian kecelakaan kapal. Berdasarkan penilaian analis, {n} {SUMBER_HF[sumber]} yang memiliki "
                    f"data dalam radius {kasus['radiusKm']:g} km tidak digunakan dalam laporan ini.")
    else:
        info = next((x for x in hasil.get("sumber", []) if x["sumber"] == sumber), {})
        if info.get("status") in ("UNAVAILABLE", "ERROR"):
            teks.append(f"Data {SUMBER_HF[sumber]} tidak dapat diambil saat analisis dijalankan karena server radar tidak dapat "
                        "dihubungi, sehingga kondisi arus dari radar ini belum disertakan.")
        else:
            teks.append(f"Tidak terdapat observasi {SUMBER_HF[sumber]} dalam radius {kasus['radiusKm']:g} km dari lokasi kejadian "
                        "selama jendela analisis; lokasi kejadian berada di luar cakupan radar atau data radar tidak tersedia "
                        "pada waktu tersebut.")
    return teks


# Bagian tetap laporan; teks mengikuti revisi analis pada laporan KK-2026-0003.
KETERBATASAN = [
    "Nilai yang ditampilkan adalah pengamatan pada lokasi stasiun/kapal, bukan kondisi tepat di titik kejadian. "
    "Jarak dan selisih waktu dicantumkan pada setiap ringkasan.",
    "Laporan ini tidak menyimpulkan penyebab kecelakaan. Interpretasi akhir berada pada analis.",
    "Nilai kosong diperlakukan sebagai data tidak tersedia, bukan nol. Rekaman dengan flag QC sumber 3 (kemungkinan buruk) "
    "atau 4 (buruk) tidak dimasukkan ke statistik.",
    "Pemetaan flag QC sumber (1 baik, 2 kemungkinan baik, 3 kemungkinan buruk, 4 buruk, 9 kosong) mengikuti skema IOC "
    "dan masih menunggu konfirmasi pemilik data.",
    "Arah angin didefinisikan berdasarkan dari mana angin bertiup.",
]

# (istilah, arti, sumber yang membuatnya relevan; None = selalu dicantumkan)
DAFTAR_ISTILAH = [
    ("VAWS (Vessel Automatic Weather Station)", "alat ukur cuaca otomatis yang terpasang di kapal; posisinya berpindah "
     "mengikuti pergerakan kapal.", "VAWS"),
    ("MAWS (Maritime Automatic Weather Station)", "stasiun cuaca otomatis maritim dengan posisi tetap di pesisir atau pelabuhan; "
     "dibedakan menurut kode asetnya (MAWS- atau AWSM-). Stasiun berkode AWSM- melaporkan ringkasan per jam dengan angin "
     "berupa kecepatan maksimum dalam satu jam.", "MAWS"),
    ("Satelit altimeter", "satelit yang mengukur tinggi gelombang laut di sepanjang lintasannya.", "COPERNICUS_L3"),
    ("Scatterometer", "sensor satelit yang mengukur kecepatan dan arah angin di permukaan laut.", "COPERNICUS_L3"),
    ("Lintasan satelit", "jalur yang diamati satelit saat melintas; data hanya tersedia di sepanjang jalur tersebut.", "COPERNICUS_L3"),
    ("SWH (Significant Wave Height)", "tinggi gelombang signifikan, yaitu rata-rata sepertiga gelombang tertinggi.", "COPERNICUS_L3"),
    ("HF Radar (High Frequency Radar)", "radar pantai yang mengukur arus permukaan laut (dan pada HF Radar Array juga gelombang) "
     "di area cakupannya dalam bentuk grid.", ("HF_RADAR_ARRAY", "HF_RADAR_MONOPOLES")),
    ("HF Radar Array", "jaringan HF Radar WERA (Selat Sunda, Yogyakarta, Padang, Natuna, Aceh, Nusa Tenggara Timur, Manado, "
     "Selayar) yang menghasilkan grid arus dan gelombang gabungan dari beberapa site.", "HF_RADAR_ARRAY"),
    ("HF Radar Monopoles", "jaringan HF Radar CODAR SeaSonde (Selat Bali, Labuan Bajo, Selat Sunda, Selat Lombok) yang menghasilkan "
     "vektor arus permukaan setiap 10 menit.", "HF_RADAR_MONOPOLES"),
    ("Radar X-Band", "radar navigasi pita X (WaMoS) di pelabuhan Batam, Belawan, dan Padang yang memetakan arus permukaan dan "
     "periode serta arah gelombang dalam radius sekitar 5 km dari radar.", "XBAND"),
    ("Periode puncak gelombang", "periode gelombang dengan energi terbesar, dalam detik.", "XBAND"),
    ("Arah arus", "arah ke mana arus mengalir, dinyatakan dalam derajat searah jarum jam dari utara; berbeda dengan arah angin "
     "yang menyatakan dari mana angin bertiup.", ("HF_RADAR_ARRAY", "HF_RADAR_MONOPOLES", "XBAND")),
    ("Hs", "tinggi gelombang signifikan hasil pengukuran HF Radar Array.", "HF_RADAR_ARRAY"),
    ("Arah angin", "arah dari mana angin bertiup, dinyatakan dalam derajat searah jarum jam dari utara "
     "(0° = Utara, 90° = Timur, 180° = Selatan, 270° = Barat).", None),
    ("Knot", "satuan kecepatan angin; 1 knot = 1 mil laut per jam ≈ 0,514 m/s.", None),
    ("Mil laut", "satuan jarak di laut; 1 mil laut = 1,852 km.", None),
    ("Skala Beaufort", "skala 0–12 untuk menyatakan kekuatan angin berdasarkan kecepatannya.", None),
    ("Δt", "selisih waktu antara pengamatan dan waktu kejadian.", None),
    ("Flag QC", "penanda mutu data yang diberikan oleh sumber data.", None),
    ("UTC", "waktu universal terkoordinasi; WIB = UTC+7, WITA = UTC+8, WIT = UTC+9.", None),
]


def lampiran(kasus: dict) -> dict:
    """Bagian tetap di akhir laporan: keterbatasan dan daftar istilah sumber yang dipilih."""
    sumber = {"MAWS" if s == "AWS_MARITIM" else s for s in kasus.get("sumber", [])}
    return {"keterbatasan": KETERBATASAN,
            "istilah": [[i, a] for i, a, s in DAFTAR_ISTILAH
                        if s is None or (s in sumber if isinstance(s, str) else bool(set(s) & sumber))]}


# ---------------------------------------------------------------- Tabel laporan
def _selisih(menit: float) -> str:
    if abs(menit) < 1:
        return "tepat waktu kejadian"
    return f"{angka(abs(menit) / 60)} jam {'sebelum' if menit < 0 else 'sesudah'}"


def _jarak(km: float) -> str:
    return f"{angka(km)} km ({angka(km / KM_PER_NM)} NM)"


def tabel_satelit(swh: list[dict], angin: list[dict], zt: str, tz: str) -> dict:
    """Satu baris per lintasan satelit terpilih, altimeter lalu scatterometer (dipakai bila total lintasan > 1)."""
    baris = []
    for jenis, daftar in (("SAT_SWH", swh), ("SAT_ANGIN", angin)):
        for x in daftar:
            t = x["terdekat"]
            jam_lintas = jam(x["mulai"], zt) if jam(x["mulai"], zt) == jam(x["akhir"], zt) else f"{jam(x['mulai'], zt)}–{jam(x['akhir'], zt)}"
            waktu = f"{tanggal_panjang(x['mulai'], zt)}, {jam_lintas} {tz}"
            if jenis == "SAT_SWH":
                v = [r["nilai"]["wave_height"] for r in x["rekaman"]]
                kategori = "Altimeter (tinggi gelombang signifikan)"
                kisaran = f"{angka(min(v), 2)}–{angka(max(v), 2)} m"
                terdekat = f"{angka(t['nilai']['wave_height'], 2)} m"
            else:
                v = [r["nilai"]["wind_speed"] * MS_KE_KNOT for r in x["rekaman"]]
                kategori = "Scatterometer (angin permukaan)"
                kisaran = f"{angka(min(v))}–{angka(max(v))} knot"
                arah = t["nilai"].get("wind_direction")
                terdekat = f"{angka(t['nilai']['wind_speed'] * MS_KE_KNOT)} knot" + (f" dari {singkat_arah(arah)} ({angka(arah, 0)}°)" if arah is not None else "")
            baris.append({"sel": [str(len(baris) + 1), x["nama"], kategori, waktu, kisaran, terdekat,
                                  _jarak(t["jarakKm"]), _selisih(t["selisihMenit"])]})
    return {
        "judul": "Lintasan satelit terpilih (altimeter dan scatterometer)" if swh and angin
        else ("Lintasan satelit altimeter terpilih" if swh else "Lintasan scatterometer terpilih"),
        "kolom": ["No", "Satelit", "Jenis Pengamatan", "Waktu Lintasan", "Kisaran Nilai",
                  "Nilai Terdekat", "Jarak Terdekat", "Selisih Waktu"],
        "baris": baris,
    }


def _alasan_kosong(kasus: dict, hasil: dict, kunci: str, ada_platform: bool, ada_layak: int | bool,
                   satuan: str = "stasiun") -> str:
    radius = f"{kasus['radiusKm']:g}"
    sumber = "COPERNICUS_L3" if kunci.startswith("SAT_") else kunci
    info = next((x for x in hasil.get("sumber", []) if x["sumber"] == sumber), {})
    if ada_layak and tidak_dipilih(kasus, kunci):
        return "Tidak digunakan; dinilai analis tidak representatif"
    if ada_layak:
        jumlah = f"{int(ada_layak)} {satuan} " if not isinstance(ada_layak, bool) else ""
        return f"Tidak termasuk aloptama yang dipilih untuk laporan ({jumlah}dalam radius {radius} km)".replace("( ", "(")
    if info.get("status") in ("UNAVAILABLE", "ERROR") and not ada_platform:
        return "Data tidak dapat diambil saat analisis"
    if ada_platform:
        return "Ada observasi dalam radius, tetapi tidak lolos kendali mutu"
    return f"Tidak ada observasi dalam radius {radius} km"


def ringkasan_eksekutif(kasus: dict, hasil: dict, f: dict, zt: str, tz: str) -> dict:
    """Tabel ringkasan: satu baris per jenis observasi, dikelompokkan In-situ dan Remote Sensing."""
    sumber = set(kasus.get("sumber", []))
    lat0, lon0 = kasus["latitude"], kasus["longitude"]

    def waktu_obs(waktu_utc: str, menit: float) -> str:
        return f"{jam(waktu_utc, zt)} {tz} ({_selisih(menit)})"

    def baris_kosong(nama: str, alasan: str) -> dict:
        return {"sel": [nama, "–", "–", "–", alasan], "kosong": True}

    insitu: list[dict] = []
    # Satu baris MAWS (kode MAWS- maupun AWSM-): stasiun terpilih terdekat.
    if "MAWS" in sumber:
        dipakai = pilih_referensi(kasus, hasil, "MAWS")
        if dipakai:
            r = _lengkapi(dict(dipakai[0]))
            lain = f" (+{len(dipakai) - 1} stasiun lain)" if len(dipakai) > 1 else ""
            maks = " (maks/jam)" if r.get("kode") == "wind_gust" else ""
            insitu.append({"sel": ["MAWS", f"{_dengan_kode(r)}{lain}", f"{_jarak(r['jarakKm'])}, {r['posisiNama']}",
                                   waktu_obs(r["obs"]["waktuUtc"], r["obs"]["selisihMenit"]),
                                   f"{_kalimat_angin(r)[:1].upper()}{_kalimat_angin(r)[1:]}{maks}; Beaufort {r['bf']}"]})
        else:
            insitu.append(baris_kosong("MAWS", _alasan_kosong(kasus, hasil, "MAWS", bool(_platform(hasil, "MAWS")),
                                                              len(ringkas_referensi(kasus, hasil, "MAWS")))))
    if "VAWS" in sumber:
        dipakai = pilih_referensi(kasus, hasil, "VAWS")
        if dipakai:
            r = _lengkapi(dict(dipakai[0]))
            lain = f" (+{len(dipakai) - 1} kapal lain)" if len(dipakai) > 1 else ""
            insitu.append({"sel": ["VAWS", f"{r['nama']}{lain}", f"{_jarak(r['jarakKm'])}, {r['posisiNama']}",
                                   waktu_obs(r["obs"]["waktuUtc"], r["obs"]["selisihMenit"]),
                                   f"{_kalimat_angin(r)[:1].upper()}{_kalimat_angin(r)[1:]}; Beaufort {r['bf']}"]})
        else:
            insitu.append(baris_kosong("VAWS", _alasan_kosong(kasus, hasil, "VAWS", bool(_platform(hasil, "VAWS")),
                                                              len(ringkas_referensi(kasus, hasil, "VAWS")), "kapal")))

    remote: list[dict] = []
    for kode, nama in (("HF_RADAR_MONOPOLES", "HF Radar Monopoles"), ("HF_RADAR_ARRAY", "HF Radar Array"),
                       ("XBAND", "Radar X-Band")):
        if kode not in sumber:
            continue
        kandidat_hf = []
        for x in pilih_radar(kasus, hasil, kode):
            a = x["p"].get("arusTerdekat")
            if a and a.get("kecepatanMs") is not None:
                kandidat_hf.append((x["p"], a))
        if not kandidat_hf:
            ada = len(radar_layak(hasil, kode))
            alasan = _alasan_kosong(kasus, hasil, kode, bool(_platform(hasil, kode)), ada, "radar")
            remote.append(baris_kosong(nama, alasan))
            continue
        p, a = min(kandidat_hf, key=lambda x: (abs(x[1]["selisihMenit"]), x[1]["jarakKm"]))
        arah = a.get("arahDeg")
        hasil_teks = (f"Arus {angka(a['kecepatanMs'], 2)} m/s ({angka(a['kecepatanMs'] * MS_KE_KNOT)} knot)"
                      + (f" menuju {nama_arah(arah)} ({angka(arah, 0)}°)" if arah is not None else ""))
        hs = [r for r in _rekaman(hasil, kode, p["id"]) if r["nilai"].get("wave_height") is not None and r["qc"].get("wave_height") in LAYAK]
        if hs:
            h = _terdekat_waktu(hs)
            hasil_teks += f"; Hs {angka(h['nilai']['wave_height'], 2)} m"
        posisi = nama_arah(bearing(lat0, lon0, *_titik_hf(p, a))).lower() if _titik_hf(p, a) else ""
        remote.append({"sel": [nama, p["nama"], f"{_jarak(a['jarakKm'])}" + (f", {posisi}" if posisi else ""),
                               waktu_obs(a["waktuUtc"], a["selisihMenit"]), hasil_teks]})
    if "COPERNICUS_L3" in sumber:
        for jenis, nama in (("SAT_SWH", "Satelit altimeter"), ("SAT_ANGIN", "Satelit scatterometer")):
            lin = pilih_lintasan(kasus, hasil, jenis)
            if not lin:
                ada = len(lintasan_satelit(hasil, jenis))
                remote.append(baris_kosong(nama, _alasan_kosong(kasus, hasil, jenis, bool(ada), ada, "lintasan")))
                continue
            x = min(lin, key=lambda y: y["terdekat"]["jarakKm"])
            t = x["terdekat"]
            lain = f" (+{len(lin) - 1} lintasan lain)" if len(lin) > 1 else ""
            if jenis == "SAT_SWH":
                hasil_teks = f"SWH {angka(t['nilai']['wave_height'], 2)} m"
            else:
                arah = t["nilai"].get("wind_direction")
                hasil_teks = (f"Angin {angka(t['nilai']['wind_speed'] * MS_KE_KNOT)} knot ({angka(t['nilai']['wind_speed'])} m/s)"
                              + (f" dari {nama_arah(arah)} ({angka(arah, 0)}°)" if arah is not None else ""))
            posisi = nama_arah(bearing(lat0, lon0, t["latitude"], t["longitude"])).lower()
            remote.append({"sel": [nama, f"{x['nama']}{lain}", f"{_jarak(t['jarakKm'])}, {posisi}",
                                   waktu_obs(t["waktuUtc"], t["selisihMenit"]), hasil_teks]})

    baris: list[dict] = []
    for grup, isi in (("Observasi In-situ (MAWS, VAWS)", insitu),
                      ("Remote Sensing (HF Radar Monopoles, HF Radar Array, Radar X-Band, Satelit)", remote)):
        baris.append({"grup": grup})
        baris.extend(isi or [{"sel": ["–", "–", "–", "–", "Sumber ini tidak dipilih pada kasus"], "kosong": True}])
    return {
        "judul": f"Ringkasan eksekutif observasi terdekat dengan lokasi dan waktu kejadian (radius {kasus['radiusKm']:g} km)",
        "kolom": ["Sumber", "Aloptama / Platform", "Jarak dan Posisi dari Lokasi Kejadian", "Waktu Observasi", "Hasil Observasi"],
        "baris": baris,
    }


def _titik_hf(p: dict, a: dict):
    """Posisi titik grid arus terdekat (bila tercatat pada ringkasan platform)."""
    pos = p.get("posisiTerdekat") or {}
    if pos.get("latitude") is None:
        return None
    return pos["latitude"], pos["longitude"]


def hitung(kasus: dict, hasil: dict, laporan: dict) -> dict:
    # Pilihan aloptama dari analis (bila ada) dipakai oleh narasi dan plot.
    kasus = {**kasus, "_pilihan": laporan.get("pilihan") or {}}
    zt = kasus["zonaTampilan"]
    tz, _ = zona(zt)
    kejadian = kasus["waktuUtc"]
    t0 = parse_utc(kejadian)
    jendela = hasil.get("jendela", {})
    radius = f"{kasus['radiusKm']:g}"
    acuan = laporan.get("waktuAcuanMenit") or 60

    f = {
        "Ship_Name": kasus.get("namaKapal") or kasus["judul"],
        "Accident_Type": kasus["jenis"].lower(),
        "Accident_Date": tanggal_panjang(kejadian, zt),
        "Accident_Time": jam(kejadian, zt),
        "TZ": tz,
        "Accident_Time_UTC": jam(kejadian, "UTC"),
        "Lat_DMS": dms(kasus["latitude"], "LU", "LS"),
        "Lon_DMS": dms(kasus["longitude"], "BT", "BB"),
        "Lat_Dec": f"{kasus['latitude']:.5f}",
        "Lon_Dec": f"{kasus['longitude']:.5f}",
        "Accident_Location_Desc": kasus.get("deskripsiLokasi") or "-",
        "T_Start": fmt_waktu(jendela.get("mulaiUtc"), zt, True),
        "T_End": fmt_waktu(jendela.get("akhirUtc"), zt, True),
        "T_Before": jam((t0 - timedelta(minutes=acuan)).isoformat(), zt),
        "T_At": jam(kejadian, zt),
        "T_After": jam((t0 + timedelta(minutes=acuan)).isoformat(), zt),
        "Radius_VAWS": radius, "Radius_MAWS": radius, "Radius_Sat": radius,
        # Baris "Radius pencarian data" hanya menyebut sumber yang dipilih pada kasus.
        "Radius_Teks": " · ".join(f"{nama}: {radius} km" for kode, nama in (
            ("VAWS", "VAWS"), ("MAWS", "MAWS"), ("HF_RADAR_ARRAY", "HF Radar Array"),
            ("HF_RADAR_MONOPOLES", "HF Radar Monopoles"), ("XBAND", "Radar X-Band"), ("COPERNICUS_L3", "Satelit"))
            if kode in kasus.get("sumber", [])) or f"{radius} km",
        "Analyst_Name": laporan.get("namaAnalis") or laporan.get("dibuatOleh") or "-",
        "Report_Date": tanggal_panjang(laporan.get("dibuatPada") or kejadian, zt),
        "Jam_Jendela": f"{jam(jendela.get('mulaiUtc', kejadian), zt)}–{jam(jendela.get('akhirUtc', kejadian), zt)}",
        "Jendela_Jam": f"±{kasus['jendelaSebelumJam']:g} jam" if kasus["jendelaSebelumJam"] == kasus["jendelaSesudahJam"]
        else f"−{kasus['jendelaSebelumJam']:g}/+{kasus['jendelaSesudahJam']:g} jam",
    }

    narasi: dict[str, list[str]] = {}

    # ---------------------------------------------------------------- VAWS
    vaws = [_lengkapi(r) for r in pilih_referensi(kasus, hasil, "VAWS")]
    if vaws:
        v1 = vaws[0]
        teks = [f"**{v1['nama']}** menjadi kapal referensi dengan jarak terdekat ke lokasi kejadian (tanda silang merah) "
                f"pada data terdekat waktu kejadian, yaitu ±{angka(v1['jarakKm'])} km ({angka(v1['nm'])} mil laut) di sebelah "
                f"{v1['posisiNama']} lokasi kejadian. Pada pukul {jam(v1['obs']['waktuUtc'], zt)} {tz}, {v1['nama']} mencatat "
                f"{_kalimat_angin(v1)}, skala Beaufort {v1['bf']}."]
        # Kapal lain cukup disebut nilainya, tanpa perbandingan "lebih kuat/lebih lemah".
        for v in vaws[1:]:
            teks.append(f"**{v['nama']}** berjarak ±{angka(v['jarakKm'])} km ({angka(v['nm'])} mil laut) di sebelah "
                        f"{v['posisiNama']} lokasi kejadian dan pada pukul {jam(v['obs']['waktuUtc'], zt)} {tz} mencatat {_kalimat_angin(v)}.")
        narasi["vaws_lokasi"] = teks
        narasi["vaws_tren"] = [
            f"Grafik mengilustrasikan kondisi angin pada {f['Accident_Date']} pukul {f['Jam_Jendela']} {tz} ({f['Jendela_Jam']} dari waktu kejadian).",
            *(_kalimat_kisaran(v["nama"], _kisaran(v["layak"], "wind_speed", jendela), zt, tz) for v in vaws),
            f"Pada waktu terdekat kejadian (pukul {jam(v1['obs']['waktuUtc'], zt)} {tz}), {v1['nama']} mencatat {_kalimat_angin(v1)}.",
        ]
        f.update({"VAWS_1": v1["nama"], "Obs_Time_VAWS": jam(v1["obs"]["waktuUtc"], zt)})
    else:
        narasi["vaws_lokasi"] = [kalimat_tanpa_data(kasus, hasil, "VAWS", "VAWS", "kapal", "data angin", f)]
        narasi["vaws_tren"] = []

    # ---------------------------------------------------------------- MAWS (kode MAWS- dan AWSM-)
    st = [_lengkapi(r) for r in pilih_referensi(kasus, hasil, "MAWS")]

    def jenis(x):
        return " (kecepatan maksimum per jam)" if x["kode"] == "wind_gust" else ""

    if not st:
        narasi["maws_lokasi"] = [kalimat_tanpa_data(kasus, hasil, "MAWS", "MAWS", "stasiun", "data angin", f)]
        narasi["maws_tren"] = []
    else:
        s1 = st[0]
        teks = [f"**{s1['nama']}** menjadi stasiun pengamatan referensi terdekat dengan lokasi kejadian (tanda silang merah), "
                f"yaitu ±{angka(s1['jarakKm'])} km ({angka(s1['nm'])} mil laut) di sebelah {s1['posisiNama']} lokasi kejadian. "
                f"Pada pukul {jam(s1['obs']['waktuUtc'], zt)} {tz} (data terdekat dengan waktu kejadian), {s1['nama']} mencatat "
                f"{_kalimat_angin(s1)}{jenis(s1)}."]
        lain = [f"{x['nama']} (±{angka(x['jarakKm'])} km di sebelah {x['posisiNama']}) mencatat {_kalimat_angin(x)}{jenis(x)}"
                for x in st[1:]]
        if lain:
            teks.append("; ".join(lain) + ".")
        if len({x["kode"] for x in st}) > 1:
            teks.append("Angin stasiun MAWS berkode aset AWSM- adalah kecepatan maksimum per jam, sehingga tidak "
                        "dibandingkan langsung dengan kecepatan angin rata-rata stasiun MAWS lainnya.")
        narasi["maws_lokasi"] = teks
        narasi["maws_tren"] = [
            f"Grafik mengilustrasikan kondisi angin pada {f['Accident_Date']} pukul {f['Jam_Jendela']} {tz}.",
            *(_kalimat_kisaran(x["nama"], _kisaran(x["layak"], x["kode"], jendela), zt, tz, jenis(x)) for x in st),
            f"Pada waktu kejadian (±{f['Accident_Time']} {tz}), {s1['nama']} mencatat {_kalimat_angin(s1)}{jenis(s1)}.",
        ]
        f.update({"MAWS_1": s1["nama"], "Obs_Time_MAWS": jam(s1["obs"]["waktuUtc"], zt)})

    # ---------------------------------------------------------------- Radar dan satelit
    for sumber, kunci in (("HF_RADAR_ARRAY", "hfr_array"), ("HF_RADAR_MONOPOLES", "hfr_mono"), ("XBAND", "xband")):
        narasi[kunci] = narasi_hf(kasus, hasil, sumber, jendela, zt, tz) if sumber in kasus.get("sumber", []) else []

    def _dt(menit):
        return f"Δt {angka(abs(menit) / 60)} jam {'sebelum' if menit < 0 else 'sesudah'} kejadian"

    teks = []
    tabel: dict[str, dict] = {}
    swh_sat = pilih_lintasan(kasus, hasil, "SAT_SWH")
    angin_sat = pilih_lintasan(kasus, hasil, "SAT_ANGIN")
    pakai_tabel = len(swh_sat) + len(angin_sat) > 1
    if pakai_tabel:
        # Lebih dari satu lintasan (gabungan altimeter + scatterometer): rincian di tabel, narasi cukup ringkasannya.
        tabel["satelit"] = tabel_satelit(swh_sat, angin_sat, zt, tz)
        jenis_ada = " dan ".join(n for n, d in (("altimeter", swh_sat), ("scatterometer", angin_sat)) if d)
        teks.append(f"Terdapat {len(swh_sat) + len(angin_sat)} lintasan satelit {jenis_ada} terpilih dalam radius "
                    f"{kasus['radiusKm']:g} km; rincian tiap lintasan disajikan pada tabel di bawah.")
        if swh_sat:
            puncak = max(swh_sat, key=lambda x: max(r["nilai"]["wave_height"] for r in x["rekaman"]))
            nilai_puncak = max(r["nilai"]["wave_height"] for r in puncak["rekaman"])
            dekat = min(swh_sat, key=lambda x: x["terdekat"]["jarakKm"])["terdekat"]
            teks.append(f"Tinggi gelombang signifikan (SWH) tertinggi {angka(nilai_puncak, 2)} m tercatat oleh altimeter "
                        f"**{puncak['nama']}**; sampel terdekat dengan lokasi kejadian ({angka(dekat['jarakKm'])} km) bernilai "
                        f"{angka(dekat['nilai']['wave_height'], 2)} m ({_dt(dekat['selisihMenit'])}).")
        if angin_sat:
            puncak = max(angin_sat, key=lambda x: max(r["nilai"]["wind_speed"] for r in x["rekaman"]))
            kn_puncak = max(r["nilai"]["wind_speed"] for r in puncak["rekaman"]) * MS_KE_KNOT
            dekat = min(angin_sat, key=lambda x: x["terdekat"]["jarakKm"])["terdekat"]
            arah = dekat["nilai"].get("wind_direction")
            teks.append(f"Angin permukaan tertinggi {angka(kn_puncak)} knot tercatat oleh scatterometer **{puncak['nama']}**; "
                        f"sel terdekat dengan lokasi kejadian ({angka(dekat['jarakKm'])} km) mencatat "
                        f"{angka(dekat['nilai']['wind_speed'] * MS_KE_KNOT)} knot"
                        f"{f' dari {nama_arah(arah)} ({angka(arah, 0)}°)' if arah is not None else ''} ({_dt(dekat['selisihMenit'])}).")
    for x in ([] if pakai_tabel else swh_sat):
        t = x["terdekat"]
        nilai = [r["nilai"]["wave_height"] for r in x["rekaman"]]
        teks.append(f"Lintasan altimeter **{x['nama']}** ({tanggal_panjang(x['mulai'], zt)} pukul {jam(x['mulai'], zt)}–{jam(x['akhir'], zt)} {tz}) "
                    f"mencatat tinggi gelombang signifikan (SWH) {angka(min(nilai), 2)}–{angka(max(nilai), 2)} m; SWH terdekat "
                    f"{angka(t['nilai']['wave_height'], 2)} m pada pukul {jam(t['waktuUtc'], zt)} {tz}, dengan jarak {angka(t['jarakKm'])} km "
                    f"dari lokasi kejadian ({_dt(t['selisihMenit'])}).")
    if not swh_sat:
        teks.append(_satelit_kosong(kasus, hasil, "SAT_SWH", "satelit altimeter (tinggi gelombang)", f))
    for x in ([] if pakai_tabel else angin_sat):
        t = x["terdekat"]
        kn = [r["nilai"]["wind_speed"] * MS_KE_KNOT for r in x["rekaman"]]
        arah = t["nilai"].get("wind_direction")
        teks.append(f"Angin permukaan dari scatterometer **{x['nama']}** pukul {jam(t['waktuUtc'], zt)} {tz} berkisar "
                    f"{angka(min(kn))}–{angka(max(kn))} knot; angin terdekat tercatat "
                    f"{angka(t['nilai']['wind_speed'] * MS_KE_KNOT)} knot ({angka(t['nilai']['wind_speed'])} m/s)"
                    f"{f' dari {nama_arah(arah)} ({angka(arah, 0)}°)' if arah is not None else ''}, dengan jarak "
                    f"{angka(t['jarakKm'])} km dari lokasi kejadian ({_dt(t['selisihMenit'])}).")
    if not angin_sat:
        teks.append(_satelit_kosong(kasus, hasil, "SAT_ANGIN", "scatterometer (angin permukaan)", f))
    teks.append("Satelit hanya mengamati sepanjang lintasannya; nilai ini adalah pengamatan pada lintasan tersebut, "
                "bukan nilai tepat di lokasi kejadian.")
    narasi["satelit"] = teks
    tabel["ringkasan"] = ringkasan_eksekutif(kasus, hasil, f, zt, tz)

    return {"isian": f, "narasi": narasi, "tabel": tabel, "kandidat": kandidat(kasus, hasil), "lampiran": lampiran(kasus)}
