"""Plot laporan mengikuti contoh pada Mind-Map Kosongan.pdf dan Template_Analysis.docx.

- Peta lokasi (persegi 1:1, ±15 x 15 cm, 300 dpi) di atas basemap OpenStreetMap
  dengan arah utara, skala, sumbu lintang/bujur, dan legenda.
- Time series angin 2 panel (16:9): panel atas kecepatan, panel bawah panah arah
  angin dengan warna sama per stasiun/kapal. Panah = arah ke mana angin bertiup.
- Setiap stasiun/kapal memakai satu warna yang sama di peta, grafik, baris arah,
  baris posisi, dan legenda. Keterangan (termasuk lokasi kejadian) ada di legenda
  di dalam plot, di sudut yang paling sedikit menutupi data.
"""
from __future__ import annotations

import io
import math
from datetime import timedelta

import matplotlib

matplotlib.use("Agg")
import matplotlib.dates as mdates  # noqa: E402
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from matplotlib.lines import Line2D  # noqa: E402

import osm  # noqa: E402
from isian import LAYAK, TENANG_KNOT, angka, nama_arah, pilih_referensi  # noqa: E402
from waktu_unit import BULAN, MS_KE_KNOT, ke_zona, parse_utc, zona  # noqa: E402

WARNA = ["#d9480f", "#1c6e8c", "#6f42c1", "#2b8a3e", "#c2255c"]
MERAH = "#c92a2a"
DPI_PETA = 300
DPI_GRAFIK = 300


def gabung(nama: list[str]) -> str:
    """["A", "B", "C"] -> "A, B, dan C"."""
    return nama[0] if len(nama) == 1 else ", ".join(nama[:-1]) + (" dan " if len(nama) == 2 else ", dan ") + nama[-1]


def tgl(d) -> str:
    return f"{d.day} {BULAN[d.month - 1]} {d.year}"


def _offset_ke_tengah(ax, x, y, i=0, jarak=58):
    """Offset label (points) yang mengarah ke tengah peta supaya label tidak keluar bingkai."""
    x0, x1 = ax.get_xlim()
    y0, y1 = ax.get_ylim()
    dx = ((x0 + x1) / 2 - x) / (x1 - x0)
    dy = ((y0 + y1) / 2 - y) / (y1 - y0)
    sudut = math.atan2(dy, dx) if abs(dx) + abs(dy) > 0.08 else math.pi / 2
    sudut += ((i % 3) - 1) * 0.55
    return jarak * math.cos(sudut), jarak * math.sin(sudut)


class _PenataLabel:
    """Menempatkan kotak label di peta tanpa saling tumpang tindih dan tetap di dalam bingkai.

    Untuk setiap label dicoba beberapa arah dan jarak (mulai dari arah ke tengah peta);
    posisi pertama yang tidak menabrak label lain dan penanda yang dilindungi dipakai.
    """

    def __init__(self, ax):
        self.ax = ax
        self.fig = ax.figure
        self.renderer = self.fig.canvas.get_renderer()
        self.terpakai = []
        # Aspek 1:1 baru diterapkan saat digambar; terapkan dulu supaya ukuran bingkai benar.
        ax.apply_aspect()
        self.bingkai = ax.get_window_extent(self.renderer)

    def lindungi(self, x, y, radius_pt=9):
        """Area di sekitar titik data (mis. lokasi kejadian) yang tidak boleh tertutup label."""
        px, py = self.ax.transData.transform((x, y))
        r = radius_pt * self.fig.dpi / 72
        self.terpakai.append((px - r, py - r, px + r, py + r))

    def _skor(self, kotak):
        """0 = bebas; makin besar makin buruk (keluar bingkai dihukum paling berat)."""
        x0, y0, x1, y1 = kotak
        b = self.bingkai
        keluar = max(0, b.x0 + 2 - x0) + max(0, x1 - b.x1 + 2) + max(0, b.y0 + 2 - y0) + max(0, y1 - b.y1 + 2)
        tindih = sum(max(0, min(x1, u1) - max(x0, u0)) * max(0, min(y1, v1) - max(y0, v0)) for u0, v0, u1, v1 in self.terpakai)
        return keluar * 1e6 + tindih

    def pasang(self, teks, x, y, i=0, jarak=58, **gaya):
        dasar = _offset_ke_tengah(self.ax, x, y, i, jarak)
        sudut0 = math.atan2(dasar[1], dasar[0])
        pilihan = [(sudut0 + k * math.pi / 6, jarak * f) for f in (1.0, 1.45, 1.9) for k in (0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6)]
        pad = 3 * self.fig.dpi / 72
        terbaik = None
        for sudut, d in pilihan:
            xy = (d * math.cos(sudut), d * math.sin(sudut))
            ann = self.ax.annotate(teks, (x, y), xytext=xy, textcoords="offset points", **gaya)
            e = ann.get_window_extent(self.renderer)
            ann.remove()
            kotak = (e.x0 - pad, e.y0 - pad, e.x1 + pad, e.y1 + pad)
            skor = self._skor(kotak)
            if terbaik is None or skor < terbaik[0]:
                terbaik = (skor, xy, kotak)
            if skor == 0:
                break
        self.terpakai.append(terbaik[2])
        return self.ax.annotate(teks, (x, y), xytext=terbaik[1], textcoords="offset points", **gaya)


def _png(fig, dpi) -> bytes:
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=dpi, bbox_inches="tight", facecolor="white")
    plt.close(fig)
    return buf.getvalue()


def _batas(lons, lats, lat0, min_km=8.0, pad=0.12):
    """Kotak persegi (dalam km) yang memuat semua titik, dengan tepi."""
    lon_min, lon_max = min(lons), max(lons)
    lat_min, lat_max = min(lats), max(lats)
    km_lon = (lon_max - lon_min) * 111.32 * math.cos(math.radians(lat0))
    km_lat = (lat_max - lat_min) * 110.57
    sisi = max(km_lon, km_lat, min_km) * (1 + 2 * pad)
    clon, clat = (lon_min + lon_max) / 2, (lat_min + lat_max) / 2
    dlon = sisi / 2 / (111.32 * math.cos(math.radians(clat)))
    dlat = sisi / 2 / 110.57
    return clon - dlon, clon + dlon, clat - dlat, clat + dlat


def _peta_dasar(kasus, lons, lats, judul, min_km=8.0):
    lon_min, lon_max, lat_min, lat_max = _batas(lons, lats, kasus["latitude"], min_km)
    fig, ax = plt.subplots(figsize=(5.9, 5.9))
    osm.pasang_basemap(ax, lon_min, lon_max, lat_min, lat_max)
    (x0, x1), (y0, y1) = osm.ke_merc([lon_min, lon_max], [lat_min, lat_max])
    ax.set_xlim(x0, x1)
    ax.set_ylim(y0, y1)
    ax.set_aspect("equal")
    osm.format_sumbu_derajat(ax)
    ax.tick_params(labelsize=7)
    ax.grid(color="#9ca3af", lw=0.4, ls="--", alpha=0.6)
    ax.set_title(judul, fontsize=9.5, fontweight="bold", color="#1f2937")
    return fig, ax, (x1 - x0)


def _kejadian(ax, kasus, label):
    """Penanda lokasi kejadian; keterangannya masuk legenda (tidak ditulis di peta)."""
    x, y = osm.ke_merc(kasus["longitude"], kasus["latitude"])
    ax.scatter([x], [y], marker="X", s=170, color=MERAH, edgecolor="white", linewidth=1.2, zorder=30)
    return Line2D([], [], marker="X", ls="", color=MERAH, markeredgecolor="white", markersize=9, label=label)


def _label_kejadian(kasus, zt, tz):
    t = ke_zona(parse_utc(kasus["waktuUtc"]), zt)
    return f"Lokasi kejadian (±{t:%H.%M} {tz})"


# Sudut kiri bawah berisi batang skala, kanan atas panah utara, kanan bawah atribusi OSM.
_BEBAN_SUDUT = {"upper left": 0, "upper right": 4, "lower left": 40, "lower right": 40}


def _legenda_dalam(ax, handles, titik):
    """Legenda di dalam peta pada sudut yang menutupi titik data paling sedikit.

    `titik` adalah koordinat data (Web Mercator) yang sebaiknya tidak tertutup.
    Mengembalikan kotak legenda (piksel) agar label lain dapat menghindarinya.
    """
    ax.apply_aspect()
    renderer = ax.figure.canvas.get_renderer()
    px = ax.transData.transform(np.asarray(titik, dtype=float).reshape(-1, 2)) if titik else np.zeros((0, 2))
    terbaik = None
    for loc, beban in _BEBAN_SUDUT.items():
        leg = ax.legend(handles=handles, loc=loc, fontsize=6.5, framealpha=0.92, edgecolor="#9ca3af", fancybox=False,
                        borderpad=0.5, handletextpad=0.6, labelspacing=0.45)
        e = leg.get_window_extent(renderer)
        tertutup = int(((px[:, 0] >= e.x0) & (px[:, 0] <= e.x1) & (px[:, 1] >= e.y0) & (px[:, 1] <= e.y1)).sum())
        skor = tertutup * 10 + beban
        if terbaik is None or skor < terbaik[0]:
            terbaik = (skor, loc)
        leg.remove()
    leg = ax.legend(handles=handles, loc=terbaik[1], fontsize=6.5, framealpha=0.92, edgecolor="#9ca3af", fancybox=False,
                    borderpad=0.5, handletextpad=0.6, labelspacing=0.45)
    leg.set_zorder(40)
    e = leg.get_window_extent(renderer)
    # Bila legenda menempati kanan atas, panah utara diletakkan tepat di bawahnya.
    ax._utara_di_bawah = ax.transData.inverted().transform((e.x0, e.y0))[1] if terbaik[1] == "upper right" else None
    return (e.x0, e.y0, e.x1, e.y1)


def _panah(ax, x, y, arah_from, panjang, warna, z=15):
    """Panah ke arah angin bertiup (FROM + 180), di koordinat Web Mercator (konformal)."""
    ke = math.radians((arah_from + 180) % 360)
    ax.annotate("", xy=(x + panjang * math.sin(ke), y + panjang * math.cos(ke)), xytext=(x, y),
                arrowprops=dict(arrowstyle="-|>", color=warna, lw=1.5, mutation_scale=9), zorder=z)


def _teks_angin(knot, arah) -> str:
    if knot < TENANG_KNOT:
        return "hampir tidak berangin"
    return f"{angka(knot)} knot" + (f" dari {nama_arah(arah)}" if arah is not None else "")


# ===================================================================== VAWS

def peta_vaws(kasus, hasil, maks_kapal=2):
    ref = pilih_referensi(kasus, hasil, "VAWS")
    if not ref:
        return None
    zt = kasus["zonaTampilan"]
    tz, _ = zona(zt)
    rek_semua = [r for k in ref for r in k["rekaman"]]
    lons = [r["longitude"] for r in rek_semua] + [kasus["longitude"]]
    lats = [r["latitude"] for r in rek_semua] + [kasus["latitude"]]
    jendela = hasil["jendela"]
    judul = (f"Jalur Kapal {gabung([k['nama'] for k in ref])} & Angin yang Terukur di Kapal\n"
             f"{tgl(ke_zona(parse_utc(jendela['mulaiUtc']), zt))}, {ke_zona(parse_utc(jendela['mulaiUtc']), zt):%H.%M}–{ke_zona(parse_utc(jendela['akhirUtc']), zt):%H.%M} {tz}")
    fig, ax, lebar = _peta_dasar(kasus, lons, lats, judul)
    panjang = lebar * 0.045
    penanda = ["o", "s", "^", "D", "v"]
    legenda = []
    penata = _PenataLabel(ax)
    penata.lindungi(*osm.ke_merc(kasus["longitude"], kasus["latitude"]), radius_pt=11)
    for r in rek_semua:  # label sebisa mungkin tidak menutupi posisi kapal
        penata.lindungi(*osm.ke_merc(r["longitude"], r["latitude"]), radius_pt=4)
    for i, k in enumerate(ref):
        legenda.append(Line2D([], [], marker=penanda[i % len(penanda)], ls="--", lw=1.0, color=WARNA[i % len(WARNA)],
                              markeredgecolor="white", markersize=6, label=k["nama"]))
    legenda.append(_kejadian(ax, kasus, _label_kejadian(kasus, zt, tz)))
    legenda.append(Line2D([], [], color="#4b5563", marker=r"$\rightarrow$", ls="", markersize=10, label="Arah angin bertiup"))
    titik = [osm.ke_merc(r["longitude"], r["latitude"]) for r in rek_semua] + [osm.ke_merc(kasus["longitude"], kasus["latitude"])]
    penata.terpakai.append(_legenda_dalam(ax, legenda, titik))
    for i, k in enumerate(ref):
        w = WARNA[i % len(WARNA)]
        rek = k["rekaman"]
        x, y = osm.ke_merc([r["longitude"] for r in rek], [r["latitude"] for r in rek])
        # Garis putus-putus hanya menghubungkan laporan berurutan, bukan jalur teramati penuh.
        ax.plot(x, y, ls="--", color=w, lw=1.0, alpha=0.7, zorder=10)
        ax.scatter(x, y, s=24, marker=penanda[i % len(penanda)], color=w, edgecolor="white", linewidth=0.5, zorder=12)
        for r, xi, yi in zip(rek, x, y):
            if r["nilai"].get("wind_direction") is not None and r["qc"].get("wind_direction") in LAYAK \
                    and r["nilai"].get("wind_speed") is not None and r["nilai"]["wind_speed"] * MS_KE_KNOT >= TENANG_KNOT:
                _panah(ax, xi, yi, r["nilai"]["wind_direction"], panjang, w)
        # Label: awal, terdekat kejadian, akhir (hanya pengamatan angin layak).
        layak = k["layak"]
        pilih = {id(layak[0]), id(k["obs"]), id(layak[-1])} if layak else set()
        for j, r in enumerate(r for r in layak if id(r) in pilih):
            xi, yi = osm.ke_merc(r["longitude"], r["latitude"])
            teks = f"{ke_zona(parse_utc(r['waktuUtc']), zt):%H.%M} {tz}\n{_teks_angin(r['nilai']['wind_speed'] * MS_KE_KNOT, r['nilai'].get('wind_direction'))}"
            penata.pasang(teks, xi, yi, j + i, 58, fontsize=6.3, ha="center", va="center", zorder=25, color="#1f2937",
                          bbox=dict(boxstyle="round,pad=0.25", fc="white", ec=w, lw=1.0, alpha=0.95),
                          arrowprops=dict(arrowstyle="-", color=w, lw=0.7, shrinkA=0, shrinkB=2))
    osm.skala_dan_utara(ax, kasus["latitude"], batas_atas=getattr(ax, "_utara_di_bawah", None))
    return _png(fig, DPI_PETA), [k["nama"] for k in ref]


def _iso(ts: float) -> str:
    from datetime import datetime, timezone
    return datetime.fromtimestamp(ts, tz=timezone.utc).isoformat()


def _koordinat_singkat(lat, lon) -> str:
    return f"{abs(lat):.2f}°{'LS' if lat < 0 else 'LU'}\n{abs(lon):.2f}°{'BT' if lon >= 0 else 'BB'}"


def timeseries_angin(kasus, hasil, sumber, maks=3, kode="wind_speed", judul=None, geser_warna=0):
    """Grafik 2 panel: kecepatan (knot) dan baris panah arah per stasiun/kapal."""
    ref = pilih_referensi(kasus, hasil, sumber, kode)
    # Stasiun MAWS berkode AWSM- hanya punya angin maksimum per jam: kode angin per stasiun.
    ada_maks = any(k.get("kode") == "wind_gust" for k in ref) and any(k.get("kode") == "wind_speed" for k in ref)
    # Warna per stasiun/kapal; peta stasiun memakai urutan yang digeser satu.
    WARNA_SERI = WARNA[geser_warna:] + WARNA[:geser_warna]
    if not ref:
        return None
    zt = kasus["zonaTampilan"]
    tz, _ = zona(zt)
    jendela = hasil["jendela"]
    x_awal = ke_zona(parse_utc(jendela["mulaiUtc"]), zt)
    x_akhir = ke_zona(parse_utc(jendela["akhirUtc"]), zt)
    t_kejadian = ke_zona(parse_utc(kasus["waktuUtc"]), zt)
    bergerak = sumber == "VAWS"
    fig = plt.figure(figsize=(8.0, 4.5 + 0.55 * max(len(ref) - 1, 0)))
    # Kapal bergerak: satu baris posisi per kapal (bukan time series satu tempat).
    tinggi = [3.2] + [0.62] * len(ref) + ([0.5] * len(ref) if bergerak else [])
    gs = fig.add_gridspec(len(tinggi), 1, height_ratios=tinggi, hspace=0.08)
    ax = fig.add_subplot(gs[0])
    maks_knot = 0
    ada_celah = False
    for i, k in enumerate(ref):
        w = WARNA_SERI[i % len(WARNA_SERI)]
        kode_k = k.get("kode") or kode
        t = [ke_zona(parse_utc(r["waktuUtc"]), zt) for r in k["layak"]]
        v = [r["nilai"][kode_k] * MS_KE_KNOT for r in k["layak"]]
        maks_knot = max([maks_knot] + v)
        interval = (k["rekaman"] and (np.median(np.diff([parse_utc(r["waktuUtc"]).timestamp() for r in k["rekaman"]])) / 60
                                      if len(k["rekaman"]) > 2 else 60)) or 60
        # Titik yang berjarak jauh (celah) disambung garis titik-titik tipis, bukan garis penuh.
        mulai = 0
        for j in range(1, len(t) + 1):
            if j == len(t) or (t[j] - t[j - 1]).total_seconds() / 60 > interval * 1.5:
                ax.plot(t[mulai:j], v[mulai:j], color=w, lw=1.6, marker="o", markersize=3.2,
                        label=(f"{k['nama']}" + (" (maks/jam)" if ada_maks and kode_k == "wind_gust" else ""))
                        if mulai == 0 else None)
                if j < len(t):
                    ax.plot(t[j - 1:j + 1], v[j - 1:j + 1], color=w, lw=0.9, ls=":", alpha=0.8)
                    ada_celah = True
                mulai = j
    ax.axvline(t_kejadian, color=MERAH, ls="--", lw=1.6, label=f"Waktu kejadian (±{t_kejadian:%H.%M} {tz})")
    ax.set_xlim(x_awal, x_akhir)
    ax.set_ylim(0, max(4, math.ceil(maks_knot * 1.25 / 2) * 2))
    semua_maks = all((k.get("kode") or kode) == "wind_gust" for k in ref)
    ax.set_ylabel("Kecepatan angin (knot)" + (" — maks per jam" if semua_maks else ""), fontsize=8)
    ax.tick_params(labelbottom=False, labelsize=7.5)
    ax.grid(color="#e5e7eb", ls="--", lw=0.6)
    if ada_celah:
        ax.plot([], [], color="#9ca3af", lw=0.9, ls=":", label="Celah data")
    ax.legend(loc="best", fontsize=6.8, framealpha=0.92, edgecolor="#9ca3af", fancybox=False, ncol=1 if len(ref) < 3 else 2)
    ax.set_title(judul or "Kecepatan & Arah Angin", fontsize=9.5, fontweight="bold")

    jam_total = (x_akhir - x_awal).total_seconds() / 3600
    for i, k in enumerate(ref):
        a = fig.add_subplot(gs[1 + i], sharex=ax)
        w = WARNA_SERI[i % len(WARNA_SERI)]
        a.set_facecolor("#fafafa")
        a.set_ylim(-1, 1)
        a.set_yticks([0])
        a.set_yticklabels([k["nama"]], fontsize=7.5, fontweight="bold", color=w)
        a.tick_params(axis="y", length=0)
        a.grid(axis="x", color="#e5e7eb", ls="--", lw=0.6)
        for s in ("top", "right"):
            a.spines[s].set_visible(False)
        # Panah dijarangkan (maks. ~30 per baris). angles="uv" membuat arah panah benar
        # di layar walaupun skala sumbu X (waktu) dan Y berbeda.
        rek = [r for r in k["layak"] if r["nilai"].get("wind_direction") is not None and r["qc"].get("wind_direction") in LAYAK]
        langkah = max(1, math.ceil(len(rek) / 30))
        kode_k = k.get("kode") or kode
        tenang = [r for r in rek[::langkah] if r["nilai"][kode_k] * MS_KE_KNOT < TENANG_KNOT]
        angin = [r for r in rek[::langkah] if r["nilai"][kode_k] * MS_KE_KNOT >= TENANG_KNOT]
        if tenang:
            a.scatter([ke_zona(parse_utc(r["waktuUtc"]), zt) for r in tenang], [0] * len(tenang), s=14,
                      facecolor="none", edgecolor=w, lw=0.9)
        if angin:
            ke = np.radians([(r["nilai"]["wind_direction"] + 180) % 360 for r in angin])
            a.quiver([mdates.date2num(ke_zona(parse_utc(r["waktuUtc"]), zt)) for r in angin], [0] * len(angin),
                     np.sin(ke), np.cos(ke), angles="uv", pivot="middle", color=w, scale=1 / 0.26,
                     scale_units="inches", width=0.0035, headwidth=4, headlength=4.5, headaxislength=4)
        a.tick_params(labelbottom=(i == len(ref) - 1 and not bergerak), labelsize=7.5)
    bawah = fig.axes[-1]
    if bergerak:
        # Baris koordinat setiap kapal pada tiap jam, warnanya sama dengan seri kapal itu.
        langkah_jam = max(1, round(jam_total / 8))
        for i, k in enumerate(ref):
            w = WARNA_SERI[i % len(WARNA_SERI)]
            b = fig.add_subplot(gs[1 + len(ref) + i], sharex=ax)
            b.set_ylim(0, 1)
            b.set_yticks([0.5])
            b.set_yticklabels([f"Posisi\n{k['nama']}"], fontsize=6.5, color=w, fontweight="bold")
            b.tick_params(axis="y", length=0, labelbottom=False)
            for s in ("top", "right", "left"):
                b.spines[s].set_visible(False)
            if i < len(ref) - 1:
                b.spines["bottom"].set_visible(False)
                b.tick_params(axis="x", length=0, labelbottom=False)
            t = x_awal.replace(minute=0, second=0, microsecond=0)
            while t <= x_akhir:
                if t > x_awal:  # jam pertama berimpit dengan label "Posisi"
                    dekat = min(k["rekaman"], key=lambda r: abs((ke_zona(parse_utc(r["waktuUtc"]), zt) - t).total_seconds()))
                    if abs((ke_zona(parse_utc(dekat["waktuUtc"]), zt) - t).total_seconds()) <= 45 * 60:
                        b.text(mdates.date2num(t), 0.5, _koordinat_singkat(dekat["latitude"], dekat["longitude"]), ha="center",
                               va="center", fontsize=5.6, color=w)
                t += timedelta(hours=langkah_jam)
            bawah = b
    bawah.xaxis.set_major_locator(mdates.HourLocator(interval=max(1, round(jam_total / 8))))
    bawah.xaxis.set_major_formatter(mdates.DateFormatter("%H:%M"))
    bawah.tick_params(axis="x", labelbottom=True, labelsize=7.5)
    bawah.set_xlabel(f"Waktu ({tz})", fontsize=8)
    return _png(fig, DPI_GRAFIK)


# ===================================================================== HF Radar

def timeseries_arus(kasus, hasil, sumber="HF_RADAR_ARRAY", nama_sumber="HF Radar", maks=3):
    """Grafik 2 panel HF Radar: kecepatan arus permukaan (m/s) dan baris panah arah arus (TO) per radar."""
    from isian import pilih_radar  # noqa: PLC0415
    # Hanya radar yang dipilih analis (bawaan: semua radar berdata).
    seri = [{"nama": x["p"]["nama"], "layak": x["arus"], "jarak": x["jarakKm"]} for x in pilih_radar(kasus, hasil, sumber)]
    seri = sorted(seri, key=lambda s: s["jarak"])[:maks]
    if not seri:
        return None
    zt = kasus["zonaTampilan"]
    tz, _ = zona(zt)
    jendela = hasil["jendela"]
    x_awal = ke_zona(parse_utc(jendela["mulaiUtc"]), zt)
    x_akhir = ke_zona(parse_utc(jendela["akhirUtc"]), zt)
    t_kejadian = ke_zona(parse_utc(kasus["waktuUtc"]), zt)
    fig = plt.figure(figsize=(8.0, 4.5 + 0.55 * max(len(seri) - 1, 0)))
    gs = fig.add_gridspec(1 + len(seri), 1, height_ratios=[3.2] + [0.62] * len(seri), hspace=0.08)
    ax = fig.add_subplot(gs[0])
    maks_v = 0.0
    ada_celah = False
    for i, s in enumerate(seri):
        w = WARNA[(i + 2) % len(WARNA)]
        t = [ke_zona(parse_utc(r["waktuUtc"]), zt) for r in s["layak"]]
        v = [r["nilai"]["current_speed"] for r in s["layak"]]
        maks_v = max([maks_v] + v)
        mulai = 0
        for j in range(1, len(t) + 1):
            # Satu berkas per jam: selang > 90 menit adalah celah data.
            if j == len(t) or (t[j] - t[j - 1]).total_seconds() / 60 > 90:
                ax.plot(t[mulai:j], v[mulai:j], color=w, lw=1.6, marker="o", markersize=3.2,
                        label=s["nama"] if mulai == 0 else None)
                if j < len(t):
                    ax.plot(t[j - 1:j + 1], v[j - 1:j + 1], color=w, lw=0.9, ls=":", alpha=0.8)
                    ada_celah = True
                mulai = j
    ax.axvline(t_kejadian, color=MERAH, ls="--", lw=1.6, label=f"Waktu kejadian (±{t_kejadian:%H.%M} {tz})")
    ax.set_xlim(x_awal, x_akhir)
    ax.set_ylim(0, max(0.5, math.ceil(maks_v * 1.25 * 4) / 4))
    ax.set_ylabel("Kecepatan arus permukaan (m/s)", fontsize=8)
    ax.tick_params(labelbottom=False, labelsize=7.5)
    ax.grid(color="#e5e7eb", ls="--", lw=0.6)
    if ada_celah:
        ax.plot([], [], color="#9ca3af", lw=0.9, ls=":", label="Celah data")
    ax.legend(loc="best", fontsize=6.8, framealpha=0.92, edgecolor="#9ca3af", fancybox=False)
    ax.set_title(f"Kecepatan & Arah Arus Permukaan — {nama_sumber} (panah = arah ke mana arus mengalir)", fontsize=9.5, fontweight="bold")

    jam_total = (x_akhir - x_awal).total_seconds() / 3600
    for i, s in enumerate(seri):
        a = fig.add_subplot(gs[1 + i], sharex=ax)
        w = WARNA[(i + 2) % len(WARNA)]
        a.set_facecolor("#fafafa")
        a.set_ylim(-1, 1)
        a.set_yticks([0])
        a.set_yticklabels([s["nama"].replace(f"{nama_sumber} ", "")], fontsize=7, fontweight="bold", color=w)
        a.tick_params(axis="y", length=0)
        a.grid(axis="x", color="#e5e7eb", ls="--", lw=0.6)
        for sp in ("top", "right"):
            a.spines[sp].set_visible(False)
        rek = [r for r in s["layak"] if r["nilai"].get("current_direction") is not None]
        if rek:
            ke = np.radians([r["nilai"]["current_direction"] for r in rek])  # sudah konvensi TO
            a.quiver([mdates.date2num(ke_zona(parse_utc(r["waktuUtc"]), zt)) for r in rek], [0] * len(rek),
                     np.sin(ke), np.cos(ke), angles="uv", pivot="middle", color=w, scale=1 / 0.26,
                     scale_units="inches", width=0.0035, headwidth=4, headlength=4.5, headaxislength=4)
        a.tick_params(labelbottom=(i == len(seri) - 1), labelsize=7.5)
    bawah = fig.axes[-1]
    bawah.xaxis.set_major_locator(mdates.HourLocator(interval=max(1, round(jam_total / 8))))
    bawah.xaxis.set_major_formatter(mdates.DateFormatter("%H:%M"))
    bawah.tick_params(axis="x", labelbottom=True, labelsize=7.5)
    bawah.set_xlabel(f"Waktu ({tz})", fontsize=8)
    return _png(fig, DPI_GRAFIK), [s["nama"] for s in seri]


# ===================================================================== MAWS / AWS

def peta_stasiun(kasus, hasil, sumber="MAWS", maks=3, kode="wind_speed"):
    """Peta stasiun MAWS terpilih (kode MAWS- dan AWSM-), dengan angin terdekat waktu kejadian."""
    ref = pilih_referensi(kasus, hasil, sumber, kode)
    if not ref:
        return None
    zt = kasus["zonaTampilan"]
    tz, _ = zona(zt)
    t_kejadian = ke_zona(parse_utc(kasus["waktuUtc"]), zt)
    lons = [k["obs"]["longitude"] for k in ref] + [kasus["longitude"]]
    lats = [k["obs"]["latitude"] for k in ref] + [kasus["latitude"]]
    fig, ax, lebar = _peta_dasar(kasus, lons, lats, f"Lokasi Stasiun MAWS Referensi & Angin Saat Kejadian ({t_kejadian:%H.%M} {tz})")
    panjang = lebar * 0.06
    legenda = []
    penata = _PenataLabel(ax)
    penata.lindungi(*osm.ke_merc(kasus["longitude"], kasus["latitude"]), radius_pt=11)
    for k in ref:
        penata.lindungi(*osm.ke_merc(k["obs"]["longitude"], k["obs"]["latitude"]), radius_pt=8)
    for i, k in enumerate(ref):
        legenda.append(Line2D([], [], marker="^", ls="", color=WARNA[(i + 1) % len(WARNA)], markeredgecolor="white", markersize=8,
                              label=k["nama"] + (f" ({k['kodeAset']})" if k.get("kodeAset") and k["kodeAset"] not in k["nama"] else "")))
    legenda.append(_kejadian(ax, kasus, _label_kejadian(kasus, zt, tz)))
    legenda.append(Line2D([], [], color="#4b5563", marker=r"$\rightarrow$", ls="", markersize=10, label="Arah angin bertiup"))
    titik = [osm.ke_merc(k["obs"]["longitude"], k["obs"]["latitude"]) for k in ref] + [osm.ke_merc(kasus["longitude"], kasus["latitude"])]
    penata.terpakai.append(_legenda_dalam(ax, legenda, titik))
    for i, k in enumerate(ref):
        w = WARNA[(i + 1) % len(WARNA)]
        x, y = osm.ke_merc(k["obs"]["longitude"], k["obs"]["latitude"])
        ax.scatter([x], [y], marker="^", s=120, color=w, edgecolor="white", linewidth=1.2, zorder=22)
        if k["arahDeg"] is not None and k["knot"] >= TENANG_KNOT:
            _panah(ax, x, y, k["arahDeg"], panjang, w, z=21)
        jam_obs = ke_zona(parse_utc(k["obs"]["waktuUtc"]), zt)
        penata.pasang(f"{k['nama']} ({angka(k['jarakKm'])} km)\n"
                    f"{jam_obs:%H.%M} {tz}: {_teks_angin(k['knot'], k['arahDeg'])}"
                    + (" (maks/jam)" if (k.get("kode") or kode) == "wind_gust" else ""),
                    x, y, i, 66, fontsize=6.5, fontweight="bold", color=w,
                    ha="center", va="center", zorder=26, bbox=dict(boxstyle="round,pad=0.25", fc="white", ec=w, lw=0.9, alpha=0.95),
                    arrowprops=dict(arrowstyle="-", color=w, lw=0.7, ls=":", shrinkA=0, shrinkB=4))
    osm.skala_dan_utara(ax, kasus["latitude"], batas_atas=getattr(ax, "_utara_di_bawah", None))
    return _png(fig, DPI_PETA), [k["nama"] for k in ref]


def timeseries_stasiun(kasus, hasil, sumber="MAWS", kode="wind_speed"):
    return timeseries_angin(kasus, hasil, sumber, 3, kode, "Kecepatan & Arah Angin — Stasiun MAWS", geser_warna=1)


# ===================================================================== Satelit

def peta_swh(kasus, lin):
    """Peta satu lintasan altimeter (dari isian.pilih_lintasan)."""
    terdekat = lin["terdekat"]
    lintasan = lin["rekaman"]
    zt = kasus["zonaTampilan"]
    tz, _ = zona(zt)
    waktu = sorted(ke_zona(parse_utc(r["waktuUtc"]), zt) for r in lintasan)
    nama = lin["nama"]
    lons = [r["longitude"] for r in lintasan] + [kasus["longitude"]]
    lats = [r["latitude"] for r in lintasan] + [kasus["latitude"]]
    fig, ax, _ = _peta_dasar(kasus, lons, lats, f"{nama} — Tinggi Gelombang Signifikan (SWH)\n"
                                                 f"Waktu lintasan: {tgl(waktu[0])}, {waktu[0]:%H.%M}–{waktu[-1]:%H.%M} {tz}", min_km=150)
    x, y = osm.ke_merc([r["longitude"] for r in lintasan], [r["latitude"] for r in lintasan])
    sc = ax.scatter(x, y, c=[r["nilai"]["wave_height"] for r in lintasan], cmap="viridis", s=14, zorder=12)
    cb = fig.colorbar(sc, ax=ax, shrink=0.75, pad=0.02)
    cb.set_label("SWH (m)", fontsize=7.5)
    cb.ax.tick_params(labelsize=6.5)
    xt, yt = osm.ke_merc(terdekat["longitude"], terdekat["latitude"])
    ax.scatter([xt], [yt], s=130, facecolor="none", edgecolor=MERAH, linewidth=1.8, zorder=31)
    menit = terdekat["selisihMenit"]
    t_dekat = ke_zona(parse_utc(terdekat["waktuUtc"]), zt)
    legenda = [
        _kejadian(ax, kasus, _label_kejadian(kasus, zt, tz)),
        Line2D([], [], marker="o", ls="", markerfacecolor="none", markeredgecolor=MERAH, markeredgewidth=1.6, markersize=9,
               label=f"SWH terdekat {angka(terdekat['nilai']['wave_height'], 2)} m\n{angka(terdekat['jarakKm'])} km · {t_dekat:%H.%M} {tz} · "
                     f"Δt {angka(abs(menit) / 60)} jam {'sebelum' if menit < 0 else 'sesudah'}"),
    ]
    _legenda_dalam(ax, legenda, list(zip(x, y)) + [osm.ke_merc(kasus["longitude"], kasus["latitude"])])
    osm.skala_dan_utara(ax, kasus["latitude"], batas_atas=getattr(ax, "_utara_di_bawah", None))
    return _png(fig, DPI_PETA), nama


def peta_angin_satelit(kasus, lin, unit="knot"):
    """Peta satu lintasan scatterometer (dari isian.pilih_lintasan)."""
    lintasan = lin["rekaman"]
    zt = kasus["zonaTampilan"]
    tz, _ = zona(zt)
    waktu = sorted(ke_zona(parse_utc(r["waktuUtc"]), zt) for r in lintasan)
    lons = [r["longitude"] for r in lintasan] + [kasus["longitude"]]
    lats = [r["latitude"] for r in lintasan] + [kasus["latitude"]]
    fig, ax, _ = _peta_dasar(kasus, lons, lats, f"{lin['nama']} — Angin Permukaan 0,25°\n"
                                                 f"Waktu ukur: {tgl(waktu[0])}, {waktu[0]:%H.%M}–{waktu[-1]:%H.%M} {tz}", min_km=150)
    x, y = osm.ke_merc([r["longitude"] for r in lintasan], [r["latitude"] for r in lintasan])
    kec = np.array([r["nilai"]["wind_speed"] * MS_KE_KNOT for r in lintasan])
    # Barb meteorologi: arah FROM -> komponen u,v ke arah tiupan.
    arah = np.radians([(r["nilai"].get("wind_direction") or 0) for r in lintasan])
    u = -kec * np.sin(arah)
    v = -kec * np.cos(arah)
    bounds = [0, 5, 10, 15, 20, 25, 30, 60]
    cmap = matplotlib.colors.ListedColormap(["#4b5563", "#22d3ee", "#2563eb", "#16a34a", "#facc15", "#f97316", "#dc2626"])
    norm = matplotlib.colors.BoundaryNorm(bounds, cmap.N)
    b = ax.barbs(x, y, u, v, kec, cmap=cmap, norm=norm, length=4.6, linewidth=0.7, zorder=12)
    cb = fig.colorbar(b, ax=ax, shrink=0.75, pad=0.02, ticks=bounds[:-1])
    cb.set_label("Kecepatan angin (knot)", fontsize=7.5)
    cb.ax.tick_params(labelsize=6.5)
    legenda = [
        _kejadian(ax, kasus, _label_kejadian(kasus, zt, tz)),
        Line2D([], [], color="#374151", marker=r"$\mathsf{\vdash}$", ls="", markersize=9, label="Barb: arah datang angin"),
    ]
    _legenda_dalam(ax, legenda, list(zip(x, y)) + [osm.ke_merc(kasus["longitude"], kasus["latitude"])])
    osm.skala_dan_utara(ax, kasus["latitude"], batas_atas=getattr(ax, "_utara_di_bawah", None))
    return _png(fig, DPI_PETA), lin["nama"]


