import { VAWS_VESSEL_MAP } from './vaws-vessels'

/** Nama kapal tanpa awalan nomor, misalnya "#37 - KFC. Jetliner" menjadi "KFC. Jetliner". */
export function vesselName(imei: string) {
  const raw = VAWS_VESSEL_MAP[imei]
  return raw ? raw.replace(/^#\d+\s*-\s*/, '') : `IMEI ${imei}`
}

/** Nomor urut VAWS dari daftar kapal, misalnya 37. */
export function vesselNumber(imei: string) {
  const match = VAWS_VESSEL_MAP[imei]?.match(/^#(\d+)/)
  return match ? Number(match[1]) : null
}

/**
 * Nomor urut VAWS sebuah kapal. `bmkg_id` dari sumber ("MMS1_VAWS_26")
 * diutamakan karena langsung dari perangkat; nomor pada daftar kapal dipakai
 * bila `bmkg_id` tidak tersedia.
 */
export function vesselVawsNumber(imei: string, bmkgId?: string | null) {
  const fromSource = bmkgId?.match(/VAWS[_#-]?(\d+)/i)?.[1]
  return fromSource ? Number(fromSource) : vesselNumber(imei)
}
