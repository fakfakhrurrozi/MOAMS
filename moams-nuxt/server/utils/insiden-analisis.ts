import type { KodeSumber, KodeVariabel, StatusRun } from '../../shared/insiden'
import { PIPELINE_VERSION, SUMBER, layakAnalisis, normalisasiSumber, ringkas, ringkasArah } from '../../shared/insiden'
import { adapterCopernicus, adapterHfRadarArray, adapterHfRadarMonopoles, adapterMawsGabungan, adapterVaws, adapterXband, type HasilAdapter, type ParameterQuery, type RekamanKanonik } from './insiden-sumber'
import { catatAudit, idBaru, insidenStore, simpanHasilRun, type KasusInsiden, type RunInsiden } from './insiden-store'

const ADAPTER: Partial<Record<KodeSumber, (p: ParameterQuery) => Promise<HasilAdapter>>> = {
  // MAWS mencakup stasiun AWS Maritim (kode AWSM-) sejak keduanya digabung.
  MAWS: adapterMawsGabungan,
  VAWS: adapterVaws,
  COPERNICUS_L3: adapterCopernicus,
  HF_RADAR_ARRAY: adapterHfRadarArray,
  HF_RADAR_MONOPOLES: adapterHfRadarMonopoles,
  XBAND: adapterXband
}

/** Interval pengiriman yang diharapkan; dipakai untuk menghitung slot yang hilang. */
const INTERVAL_DIHARAPKAN_MENIT: Partial<Record<KodeSumber, number>> = { MAWS: 10, AWS_MARITIM: 60, HF_RADAR_ARRAY: 60, HF_RADAR_MONOPOLES: 60, XBAND: 60 }
/** Stasiun MAWS berkode AWSM- melapor per jam. */
const INTERVAL_AWSM_MENIT = 60

export function parameterDariKasus(kasus: KasusInsiden) {
  return {
    waktuKejadianUtc: kasus.waktuUtc,
    waktuInput: kasus.waktuInput,
    latitude: kasus.latitude,
    longitude: kasus.longitude,
    jendelaSebelumJam: kasus.jendelaSebelumJam,
    jendelaSesudahJam: kasus.jendelaSesudahJam,
    radiusKm: kasus.radiusKm,
    zonaTampilan: kasus.zonaTampilan,
    unitAngin: kasus.unitAngin,
    sumber: normalisasiSumber(kasus.sumber),
    variabel: [...kasus.variabel]
  }
}

function median(nilai: number[]) {
  if (!nilai.length) return null
  const urut = [...nilai].sort((a, b) => a - b)
  const t = Math.floor(urut.length / 2)
  return urut.length % 2 ? urut[t]! : (urut[t - 1]! + urut[t]!) / 2
}

function statistikVariabel(rekaman: RekamanKanonik[], kode: KodeVariabel) {
  const hitung = { pass: 0, warn: 0, fail: 0, missing: 0, unknown: 0 }
  const layak: number[] = []
  for (const r of rekaman) {
    const status = r.qc[kode]
    if (status === undefined) continue
    hitung[status.toLowerCase() as keyof typeof hitung]++
    const v = r.nilai[kode]
    if (typeof v === 'number' && layakAnalisis(status)) layak.push(v)
  }
  const tersedia = Object.values(hitung).some(Boolean)
  if (!tersedia) return null
  return {
    qc: hitung,
    ...(kode === 'wind_direction' || kode === 'current_direction' ? { arah: ringkasArah(layak) } : { ringkasan: ringkas(layak) })
  }
}

function ringkasPlatform(
  sumber: KodeSumber,
  rekaman: RekamanKanonik[],
  variabel: KodeVariabel[],
  jendela: { mulaiMs: number; akhirMs: number }
) {
  const urut = [...rekaman].sort((a, b) => a.waktuUtc.localeCompare(b.waktuUtc))
  // Dipanggil hanya untuk platform yang punya rekaman.
  const pertama = urut[0]!
  const terakhir = urut.at(-1)!
  // HF Radar Array menyimpan arus dan gelombang dari berkas berbeda (menit berbeda);
  // kontinuitas dinilai dari produk arus saja supaya selang 1 jam tidak terbaca 10 menit.
  const dasarWaktu = (sumber.startsWith('HF_RADAR') || sumber === 'XBAND') && urut.some(r => typeof r.nilai.current_speed === 'number')
    ? urut.filter(r => typeof r.nilai.current_speed === 'number')
    : urut
  const waktu = dasarWaktu.map(r => Date.parse(r.waktuUtc))
  const duplikat = waktu.filter((t, i) => i > 0 && t === waktu[i - 1]).length
  const unik = [...new Set(waktu)]
  const selang = unik.slice(1).map((t, i) => (t - unik[i]!) / 60000)
  const intervalAktual = median(selang)
  const intervalHarapan = pertama.jaringan === 'AWSM' ? INTERVAL_AWSM_MENIT : INTERVAL_DIHARAPKAN_MENIT[sumber] ?? null
  const celahBesar = selang.filter(s => s > (intervalHarapan ?? intervalAktual ?? 0) * 1.5).length
  // Slot yang diharapkan dihitung atas seluruh jendela (sampai "sekarang" bila
  // jendela belum berakhir), supaya data yang berhenti di tengah jendela ikut terhitung hilang.
  let slotDiharapkan: number | null = null
  if (intervalHarapan) {
    const langkah = intervalHarapan * 60000
    const awal = Math.ceil(jendela.mulaiMs / langkah) * langkah
    const akhir = Math.min(jendela.akhirMs, Date.now())
    slotDiharapkan = akhir >= awal ? Math.floor((akhir - awal) / langkah) + 1 : 0
  }

  const terdekatWaktu = urut.reduce<RekamanKanonik | null>((best, r) =>
    !best || Math.abs(r.selisihMenit) < Math.abs(best.selisihMenit) ? r : best, null)
  const terdekatJarak = urut.reduce<RekamanKanonik | null>((best, r) =>
    !best || r.jarakKm < best.jarakKm ? r : best, null)

  // Observasi angin terdekat waktu kejadian yang lolos QC, untuk tabel ringkasan.
  // Sumber tanpa angin rata-rata (AWS Maritim) memakai angin maksimum per jam,
  // dan jenisnya dicantumkan supaya keduanya tidak tertukar.
  const adaRataRata = urut.some(r => r.qc.wind_speed !== undefined)
  const kodeAngin: KodeVariabel = adaRataRata ? 'wind_speed' : 'wind_gust'
  const anginLayak = urut.filter(r => typeof r.nilai[kodeAngin] === 'number' && layakAnalisis(r.qc[kodeAngin]!))
  const anginTerdekat = anginLayak.reduce<RekamanKanonik | null>((best, r) =>
    !best || Math.abs(r.selisihMenit) < Math.abs(best.selisihMenit) ? r : best, null)

  const statistik: Record<string, any> = {}
  for (const kode of variabel) {
    const s = statistikVariabel(urut, kode)
    if (s) statistik[kode] = s
  }

  const jarak = urut.map(r => r.jarakKm)
  return {
    id: pertama.platformId,
    nama: pertama.platformNama,
    ...(pertama.jaringan ? { jaringan: pertama.jaringan } : {}),
    ...(pertama.kodeAset ? { kodeAset: pertama.kodeAset } : {}),
    jumlahRekaman: urut.length,
    jarakMinKm: Math.min(...jarak),
    jarakMaksKm: Math.max(...jarak),
    posisiTerdekat: terdekatJarak ? { latitude: terdekatJarak.latitude, longitude: terdekatJarak.longitude, waktuUtc: terdekatJarak.waktuUtc } : null,
    cakupan: { mulaiUtc: pertama.waktuUtc, akhirUtc: terakhir.waktuUtc },
    interval: {
      aktualMenit: intervalAktual,
      diharapkanMenit: intervalHarapan,
      celahBesar,
      slotDiharapkan,
      slotHilang: slotDiharapkan === null ? null : Math.max(0, slotDiharapkan - unik.length)
    },
    duplikat,
    terdekatWaktu: terdekatWaktu ? { waktuUtc: terdekatWaktu.waktuUtc, selisihMenit: terdekatWaktu.selisihMenit, jarakKm: terdekatWaktu.jarakKm } : null,
    anginTerdekat: anginTerdekat
      ? {
          waktuUtc: anginTerdekat.waktuUtc,
          selisihMenit: anginTerdekat.selisihMenit,
          jarakKm: anginTerdekat.jarakKm,
          kecepatanMs: anginTerdekat.nilai[kodeAngin],
          jenis: kodeAngin === 'wind_speed' ? 'RATA_RATA' : 'MAKS_1_JAM',
          arahDeg: layakAnalisis(anginTerdekat.qc.wind_direction || 'MISSING') ? anginTerdekat.nilai.wind_direction ?? null : null
        }
      : null,
    jumlahPosisiTanpaAngin: urut.filter(r => r.nilai[kodeAngin] === null).length,
    // HF Radar: arus permukaan layak terdekat waktu kejadian (arah TO).
    arusTerdekat: (() => {
      const layak = urut.filter(r => typeof r.nilai.current_speed === 'number' && layakAnalisis(r.qc.current_speed || 'MISSING'))
      const t = layak.reduce<RekamanKanonik | null>((best, r) => !best || Math.abs(r.selisihMenit) < Math.abs(best.selisihMenit) ? r : best, null)
      return t ? { waktuUtc: t.waktuUtc, selisihMenit: t.selisihMenit, jarakKm: t.jarakKm, kecepatanMs: t.nilai.current_speed, arahDeg: t.nilai.current_direction ?? null } : null
    })(),
    // Satelit: kelas bukti (blueprint 05-algorithms/04) dan SWH layak terdekat secara jarak.
    jenisBukti: (pertama.flagSumber as any)?.jenisBukti || null,
    gelombangTerdekat: (() => {
      const layak = urut.filter(r => typeof r.nilai.wave_height === 'number' && layakAnalisis(r.qc.wave_height!))
      const t = layak.reduce<RekamanKanonik | null>((best, r) => !best || r.jarakKm < best.jarakKm ? r : best, null)
      return t ? { waktuUtc: t.waktuUtc, selisihMenit: t.selisihMenit, jarakKm: t.jarakKm, nilaiM: t.nilai.wave_height } : null
    })(),
    statistik
  }
}

function catatanKeterbatasan(variabel: KodeVariabel[], sumber: KodeSumber[], adaAwsm = false) {
  const c: string[] = [
    'Nilai yang ditampilkan adalah pengamatan pada lokasi stasiun/kapal, bukan kondisi tepat di titik kejadian. Jarak dan selisih waktu dicantumkan pada setiap ringkasan.',
    'Laporan ini tidak menyimpulkan penyebab kecelakaan. Interpretasi akhir berada pada analis.',
    'Nilai kosong diperlakukan sebagai data tidak tersedia, bukan nol. Rekaman dengan flag QC sumber 3 (kemungkinan buruk) atau 4 (buruk) tidak dimasukkan ke statistik.',
    'Pemetaan flag QC sumber (1 baik, 2 kemungkinan baik, 3 kemungkinan buruk, 4 buruk, 9 kosong) mengikuti skema IOC dan masih menunggu konfirmasi pemilik data.'
  ]
  if (variabel.includes('wind_direction')) c.push('Arah angin memakai konvensi FROM (arah datangnya angin). Rata-rata arah dihitung secara melingkar.')
  if (sumber.includes('VAWS')) c.push('Kecepatan angin VAWS berasal dari field wind_force yang dipetakan sebagai m/s; validasi semantik field ini masih terbuka (O-003). VAWS bergerak, sehingga jarak dihitung untuk setiap pesan.')
  if (sumber.includes('AWS_MARITIM') || adaAwsm) c.push('Stasiun MAWS berkode aset AWSM- berupa ringkasan per jam (UTC) dari API monitoring dan hanya tersimpan 30 hari terakhir. Waktu rekaman diletakkan di tengah jam; angin yang tersedia adalah kecepatan maksimum per jam, bukan rata-rata, sehingga tidak dibandingkan langsung dengan kecepatan angin rata-rata stasiun MAWS lainnya dan VAWS.')
  if (sumber.includes('COPERNICUS_L3')) {
    c.push('SWH satelit (altimeter, SWATH_OBSERVATION) adalah sampel along-track 1 Hz dengan waktu dan posisi masing-masing; satelit hanya mengamati sepanjang lintasannya sehingga ketiadaan sampel bukan berarti laut tenang. VAVH adalah nilai terfilter produsen; flag sampel (value_qc) selalu 0 sehingga status QC dicatat UNKNOWN.')
    c.push('Angin scatterometer berasal dari produk grid harian (GRID_PRODUCT) 0,25°; hanya sel dengan waktu ukur (measurement_time) di dalam jendela yang dipakai. Arah produk berkonvensi TO dan telah diubah ke FROM. Sel dengan flag kualitas produk yang menyatakan nilai tidak dapat dipakai tidak dimasukkan ke statistik.')
    c.push('Prediksi lintasan satelit (overpass) tidak termasuk; yang dilaporkan hanya pengamatan yang benar-benar ada.')
  }
  if (sumber.includes('HF_RADAR_ARRAY') || sumber.includes('HF_RADAR_MONOPOLES')) {
    c.push('HF Radar adalah produk grid (GRID_PRODUCT): nilai diambil dari titik grid valid terdekat dengan lokasi kejadian di dalam radius, satu berkas per jam (maks. ±24 jam dari kejadian). Arus permukaan mewakili lapisan teratas laut (sekitar 1 m), bukan arus di kedalaman lambung kapal. Arah arus memakai konvensi TO (arah ke mana arus mengalir), berbeda dengan arah angin (FROM). Cakupan HF Radar terbatas pada perairan di sekitar stasiunnya.')
  }
  if (sumber.includes('HF_RADAR_ARRAY')) c.push('HF Radar Array (WERA) tidak menyediakan flag mutu vektor yang setara skema IOC, sehingga status QC dicatat UNKNOWN. Tinggi gelombang (Hs) berasal dari grid gelombang gabungan.')
  if (sumber.includes('XBAND')) c.push('Radar X-Band (WaMoS, Batam/Belawan/Padang) dibaca dari berkas HRC per jam. Cakupannya hanya sekitar 5 km dari radar. QC bawaan alat dalam keadaan nonaktif, sehingga hanya kotak dengan penanda mutu IQ = 0 yang dipakai dan nilai yang dilaporkan adalah median kotak valid dalam 1 km dari kotak terdekat (arah: rerata vektor); status QC dicatat UNKNOWN. Nilai arus X-Band belum divalidasi dengan pengukuran langsung, dan tinggi gelombang tidak tersedia di HRC.')
  if (sumber.includes('HF_RADAR_MONOPOLES')) c.push('HF Radar Monopoles (CODAR) dibaca dari berkas total TUV (flag vektor VFLG: 0 = baik, selain itu tidak dimasukkan ke statistik) atau, untuk periode yang hanya tersimpan sebagai NetCDF, dari berkas NetCDF yang tidak membawa flag vektor sehingga status QC-nya dicatat UNKNOWN.')
  if (variabel.includes('rain_intensity')) c.push('Intensitas hujan (rr) ditampilkan dengan unit sumber yang belum dikonfirmasi dan tidak dijumlahkan menjadi akumulasi.')
  if (variabel.includes('water_level')) c.push('Water level dalam meter dengan datum sumber yang belum dikonfirmasi; jangan dibandingkan antarlokasi sebagai elevasi terhadap MSL.')
  if (variabel.includes('sea_temperature')) c.push('Suhu permukaan laut sumber dalam Kelvin dan dikonversi ke °C (K − 273,15).')
  if (variabel.includes('air_pressure')) c.push('Tekanan udara sumber dalam Pa dan dikonversi ke hPa.')
  return c
}

async function eksekusiRun(run: RunInsiden, kasus: KasusInsiden) {
  const kejadianMs = Date.parse(kasus.waktuUtc)
  const p: ParameterQuery = {
    latitude: kasus.latitude,
    longitude: kasus.longitude,
    waktuKejadianUtc: new Date(kejadianMs),
    mulaiUtc: new Date(kejadianMs - kasus.jendelaSebelumJam * 3600_000),
    akhirUtc: new Date(kejadianMs + kasus.jendelaSesudahJam * 3600_000),
    radiusKm: kasus.radiusKm
  }

  const daftarSumber = normalisasiSumber(kasus.sumber)
  const hasilSumber = await Promise.all(daftarSumber.map(async (kode) => {
    const mulai = Date.now()
    const info = SUMBER.find(s => s.kode === kode)
    const adapter = ADAPTER[kode]
    if (!info?.aktif || !adapter) {
      return {
        hasil: {
          sumber: kode, status: 'SKIPPED' as const, pesan: info?.alasanNonaktif || 'Adapter belum tersedia.',
          jumlahMentah: 0, dipotong: false, rekaman: [], sumberData: {}
        },
        durasiMs: 0
      }
    }
    try {
      return { hasil: await adapter(p), durasiMs: Date.now() - mulai }
    } catch {
      // Adapter seharusnya menangkap galatnya sendiri; ini jaring terakhir agar
      // satu sumber tidak menggagalkan sumber lain.
      return {
        hasil: { sumber: kode, status: 'ERROR' as const, pesan: 'Kesalahan tak terduga pada adapter.', jumlahMentah: 0, dipotong: false, rekaman: [], sumberData: {} },
        durasiMs: Date.now() - mulai
      }
    }
  }))

  const sumberDetail = hasilSumber.map(({ hasil, durasiMs }) => {
    const perPlatform = new Map<string, RekamanKanonik[]>()
    for (const r of hasil.rekaman) {
      const list = perPlatform.get(r.platformId)
      if (list) list.push(r)
      else perPlatform.set(r.platformId, [r])
    }
    const platform = [...perPlatform.values()]
      .map(list => ringkasPlatform(hasil.sumber, list, kasus.variabel, { mulaiMs: p.mulaiUtc.getTime(), akhirMs: p.akhirUtc.getTime() }))
      .sort((a, b) => a.jarakMinKm - b.jarakMinKm)
    return {
      sumber: hasil.sumber,
      status: hasil.status,
      pesan: hasil.pesan,
      jumlahMentah: hasil.jumlahMentah,
      jumlahDalamRadius: hasil.rekaman.length,
      dipotong: hasil.dipotong,
      sumberData: hasil.sumberData,
      durasiMs,
      platform
    }
  })

  const statusDijalankan = sumberDetail.filter(s => s.status !== 'SKIPPED')
  const berhasil = statusDijalankan.filter(s => s.status === 'SUCCESS' || s.status === 'NO_DATA')
  const gagal = statusDijalankan.filter(s => s.status === 'ERROR' || s.status === 'UNAVAILABLE')
  let status: StatusRun = 'SUCCEEDED'
  if (!statusDijalankan.length || gagal.length === statusDijalankan.length) status = 'FAILED'
  else if (berhasil.length < sumberDetail.length) status = 'PARTIAL'

  const selesai = new Date().toISOString()
  const rekaman = hasilSumber.flatMap(({ hasil }) => hasil.rekaman)
    .sort((a, b) => a.waktuUtc.localeCompare(b.waktuUtc))

  await simpanHasilRun(run.id, {
    runId: run.id,
    kasusId: kasus.id,
    nomorRun: run.nomorRun,
    pipelineVersion: PIPELINE_VERSION,
    parameter: run.parameter,
    jendela: { mulaiUtc: p.mulaiUtc.toISOString(), akhirUtc: p.akhirUtc.toISOString() },
    dimulai: run.dimulai,
    selesai,
    status,
    sumber: sumberDetail,
    keterbatasan: catatanKeterbatasan(kasus.variabel, daftarSumber, rekaman.some(r => r.jaringan === 'AWSM')),
    rekaman
  })

  await insidenStore.update((isi) => {
    const target = isi.run.find(r => r.id === run.id)
    if (!target) return
    target.status = status
    target.selesai = selesai
    target.sumber = sumberDetail.map(s => ({
      sumber: s.sumber,
      status: s.status,
      pesan: s.pesan,
      jumlahMentah: s.jumlahMentah,
      jumlahDalamRadius: s.jumlahDalamRadius,
      jumlahPlatform: s.platform.length,
      durasiMs: s.durasiMs
    }))
  })
}

/**
 * Membuat run baru dan menjalankannya di latar. Pemanggil langsung menerima
 * ID run lalu memantau statusnya, supaya request web tidak menunggu sumber.
 */
export async function mulaiRun(kasus: KasusInsiden, username: string) {
  const run: RunInsiden = {
    id: idBaru(),
    kasusId: kasus.id,
    nomorRun: 0,
    status: 'RUNNING',
    pipelineVersion: PIPELINE_VERSION,
    parameter: parameterDariKasus(kasus),
    sumber: normalisasiSumber(kasus.sumber).map(sumber => ({ sumber, status: 'PENDING', pesan: '', jumlahMentah: 0, jumlahDalamRadius: 0, jumlahPlatform: 0, durasiMs: 0 })),
    dimulai: new Date().toISOString(),
    selesai: null,
    dijalankanOleh: username
  }
  await insidenStore.update((isi) => {
    run.nomorRun = isi.run.filter(r => r.kasusId === kasus.id).length + 1
    isi.run.push(run)
    catatAudit(isi, { oleh: username, aksi: 'RUN_DIMULAI', target: kasus.id, detail: { runId: run.id, parameter: run.parameter } })
  })

  eksekusiRun(run, kasus).catch(async (error) => {
    console.error('[insiden] run gagal', run.id, error?.message || error)
    await insidenStore.update((isi) => {
      const target = isi.run.find(r => r.id === run.id)
      if (target) { target.status = 'FAILED'; target.selesai = new Date().toISOString() }
    }).catch(() => undefined)
  })
  return run
}
