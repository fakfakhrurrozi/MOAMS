import sumber from '../daftar-aloptama.json'
import type { Asset, AssetContact, MoamsData } from '../types'
import { vawsNumberOfAsset } from '../vaws-assets'

/**
 * Melengkapi data aset dari "Daftar Aloptama (1).xlsx" dan "Daftar Kontak Crew
 * Kapal Project VAWS-1" (lihat scripts/konversi_daftar_aloptama.py).
 *
 * Prinsipnya hanya mengisi field yang masih kosong atau masih bernilai bawaan
 * impor awal, supaya isian pengguna tidak tertimpa. Pengecualian yang disengaja:
 * - koordinat AWS Maritim yang dikoreksi pada lembar kerja (selisih > 50 m);
 * - nama dan site AWS Maritim yang berganti (Cilegon menjadi Ciwandan);
 * - Nama/Site AWS yang sebelumnya hanya menyalin nama aset;
 * - penanggung jawab AWS yang masih "Pusat Meteorologi Maritim" (nilai bawaan).
 */
export const DAFTAR_ALOPTAMA_MIGRATION = 'daftar-aloptama-2026-10'

export interface DaftarAloptamaReport {
  updated: Record<string, number>
  fieldsFilled: number
  contactsAdded: number
  coordinatesCorrected: string[]
  renamed: string[]
  notInRegistry: string[]
}

const DEFAULT_CUSTODIAN = 'Pusat Meteorologi Maritim'

function key(value?: string) {
  return String(value || '')
    .toUpperCase()
    .replace(/^(MAWS|AWS MARITIM|AWS PELABUHAN)\s+/, '')
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function fundingLabel(value: string) {
  const v = value.trim().toUpperCase()
  if (v === 'RM') return 'Rupiah Murni (RM)'
  if (v === 'PINJAMAN LN') return 'Pinjaman Luar Negeri (PLN)'
  if (v === 'PINJAMAN SBSN') return 'Surat Berharga Syariah Negara (SBSN)'
  return value.trim()
}

function landLabel(value: string) {
  return value.replace(/Surat izin/gi, 'Surat Izin').replace(/\s*\/\s*/g, ' / ').trim()
}

export function applyDaftarAloptama(data: MoamsData): DaftarAloptamaReport {
  const report: DaftarAloptamaReport = {
    updated: {}, fieldsFilled: 0, contactsAdded: 0, coordinatesCorrected: [], renamed: [], notInRegistry: []
  }
  const touched = new Set<string>()

  const fill = <K extends keyof Asset>(asset: Asset, field: K, value: Asset[K] | undefined | '', replaceWhen?: (current: Asset[K]) => boolean) => {
    if (value === undefined || value === null || value === '') return
    const current = asset[field]
    const empty = current === undefined || current === null || current === '' || (Array.isArray(current) && !current.length)
    if (!empty && !(replaceWhen && replaceWhen(current))) return
    if (current === value) return
    asset[field] = value as Asset[K]
    report.fieldsFilled += 1
    touched.add(asset.id)
  }
  const count = (category: string) => { report.updated[category] = (report.updated[category] || 0) + 1 }

  // ---------------------------------------------------------- AWS Maritim
  for (const row of sumber.aws) {
    const asset = data.assets.find(item => item.category === 'AWS_MARITIM' && (item.code === row.bmkgId || item.inventoryNumber === row.bmkgId))
    if (!asset) { report.notInRegistry.push(row.name); continue }
    const namaLama = asset.name
    if (asset.name !== row.name) {
      report.renamed.push(`${asset.name} -> ${row.name}`)
      asset.name = row.name
      touched.add(asset.id)
    }
    fill(asset, 'siteName', row.port || row.name, current => current === asset.name || /^AWS Maritim/i.test(String(current)))
    fill(asset, 'district', row.district)
    fill(asset, 'village', row.village)
    fill(asset, 'custodianName', row.responsibleUnit, current => current === DEFAULT_CUSTODIAN)
    fill(asset, 'procurementYear', row.procurementYear ?? undefined)
    const dana = (sumber.awsFunding as Record<string, string>)[key(row.name)] || (sumber.awsFunding as Record<string, string>)[key(namaLama)]
    fill(asset, 'fundingSource', dana ? fundingLabel(dana) : undefined)
    if (row.latitude != null && row.longitude != null
      && Math.max(Math.abs(row.latitude - asset.latitude), Math.abs(row.longitude - asset.longitude)) > 0.0005) {
      report.coordinatesCorrected.push(`${asset.name}: ${asset.latitude}, ${asset.longitude} -> ${row.latitude}, ${row.longitude}`)
      asset.latitude = row.latitude
      asset.longitude = row.longitude
      touched.add(asset.id)
    }
    count('AWS_MARITIM')
  }

  // ---------------------------------------------------------------- MAWS
  for (const row of sumber.maws) {
    const asset = data.assets.find(item => item.category === 'MAWS'
      && [item.monitoringStationName, item.name].some(value => key(value) === row.key))
    if (!asset) { report.notInRegistry.push(row.name); continue }
    fill(asset, 'district', row.district)
    fill(asset, 'village', row.village)
    fill(asset, 'custodianName', row.responsibleUnit, current => current === DEFAULT_CUSTODIAN)
    fill(asset, 'landOwnershipStatus', row.landStatus ? landLabel(row.landStatus) : undefined)
    fill(asset, 'eventsAtFacility', row.event)
    count('MAWS')
  }

  // ---------------------------------------------------------------- VAWS
  const offices = sumber.operatorOffices as Array<{ name: string; phone: string; area: string }>
  for (const row of sumber.vaws) {
    const asset = data.assets.find(item => item.category === 'VAWS' && vawsNumberOfAsset(item) === row.number)
    if (!asset) { report.notInRegistry.push(`VAWS #${row.number} ${row.vesselName}`); continue }
    fill(asset, 'installationDate', row.installationDate)
    if (row.pks) fill(asset, 'pksPartner', row.operator)
    fill(asset, 'eventsAtFacility', row.event)
    // Laporan VAWS dikirim tiap jam; nilai 10 menit berasal dari bawaan impor awal.
    fill(asset, 'transmissionIntervalMinutes', 60, current => current === 10)

    const crew = ((sumber.vawsContacts as Record<string, Array<{ name: string; phone: string; area: string; vessel: string }>>)[String(row.number)] || [])
    if (!asset.contacts?.length && crew.length) {
      const vessel = key(asset.name)
      const contacts: AssetContact[] = crew.map(person => ({
        name: person.name,
        phone: person.phone,
        role: person.vessel && key(person.vessel) !== vessel && !key(person.vessel).startsWith(vessel)
          ? `Kru kapal (${person.vessel})`
          : 'Kru kapal',
        organization: person.area || row.operator
      }))
      const areas = new Set(crew.map(person => person.area).filter(Boolean))
      for (const office of offices.filter(item => areas.has(item.area))) {
        contacts.push({ name: office.name, phone: office.phone, role: 'Kantor operator', organization: office.area })
      }
      asset.contacts = contacts
      report.contactsAdded += contacts.length
      touched.add(asset.id)
    }
    count('VAWS')
  }

  // ------------------------------------------------------- HF Radar & X-Band
  for (const row of sumber.radar) {
    const asset = data.assets.find(item => ['HF_RADAR_MONOPOLES', 'HF_RADAR_ARRAY', 'RADAR_MARITIM'].includes(item.category)
      && ((row.siteCode && (item.code === row.siteCode || item.inventoryNumber === row.siteCode))
        || item.name === row.name
        || (row.location && item.siteName === row.location)))
    if (!asset) { report.notInRegistry.push(row.name); continue }
    fill(asset, 'district', row.district)
    fill(asset, 'village', row.village)
    fill(asset, 'fundingSource', row.fundingSource ? fundingLabel(row.fundingSource) : undefined)
    fill(asset, 'landOwnershipStatus', row.landStatus ? landLabel(row.landStatus) : undefined)
    fill(asset, 'networkPurpose', row.purpose)
    const spesifikasi = [
      row.frequency && `Frekuensi ${row.frequency}`,
      row.radarType && `jenis ${row.radarType}`,
      row.rangeCategory && `jangkauan ${row.rangeCategory}`
    ].filter(Boolean).join('; ')
    fill(asset, 'instrumentSpecifications', spesifikasi)
    count(asset.category)
  }

  for (const asset of data.assets) if (touched.has(asset.id)) asset.updatedAt = new Date().toISOString()
  return report
}
