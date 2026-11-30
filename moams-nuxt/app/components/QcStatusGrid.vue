<script setup lang="ts">
const props = withDefaults(defineProps<{
  rowLabel: string
  rows: string[]
  parameters: string[]
  paramLabels: Record<string, string>
  values: Record<string, Record<string, number | null>>
  /**
   * 'dua': cara baca MAWS (4 buruk, selain itu valid).
   * 'empat': flag QC 4 tingkat seperti AWS Maritim (1 baik, 2 kemungkinan baik,
   * 3 kemungkinan buruk, 4 buruk). Pada cara baca 'dua', flag 3 ikut terbaca
   * valid, sehingga data yang diragukan tampak baik.
   */
  skala?: 'dua' | 'empat'
  /** Keterangan tambahan per sel (misalnya kondisi sensor), tampil saat diarahkan. */
  notes?: Record<string, Record<string, string | null>>
}>(), { skala: 'dua' })

interface Sel { kelas: string; teks: string; judul: string }

function cell(row: string, param: string): Sel {
  const value = props.values[row]?.[param]
  const missing = value === null || value === undefined || value === 0 || value === 9
  if (props.skala === 'empat') {
    if (missing) return { kelas: 'qc-none', teks: '-', judul: 'Tidak ada data' }
    if (value === 1) return { kelas: 'qc-valid', teks: 'OK', judul: 'Flag 1: baik' }
    if (value === 2) return { kelas: 'qc-probably-good', teks: 'OK?', judul: 'Flag 2: kemungkinan baik' }
    if (value === 3) return { kelas: 'qc-bad', teks: 'Ragu', judul: 'Flag 3: kemungkinan buruk' }
    if (value === 4) return { kelas: 'qc-missing', teks: 'Bad', judul: 'Flag 4: buruk' }
    return { kelas: 'qc-none', teks: String(value), judul: `Flag ${value}` }
  }
  if (missing) return { kelas: 'qc-missing', teks: '-', judul: 'Missing' }
  if (value === 4) return { kelas: 'qc-bad', teks: 'Bad', judul: 'Bad Data' }
  return { kelas: 'qc-valid', teks: 'OK', judul: 'Valid' }
}

function title(row: string, param: string) {
  const note = props.notes?.[row]?.[param]
  const judul = cell(row, param).judul
  return note ? `${judul} · Sensor: ${note}` : judul
}
</script>

<template>
  <div class="qc-grid-wrap">
    <table class="qc-grid">
      <thead>
        <tr>
          <th>{{ rowLabel }}</th>
          <th v-for="param in parameters" :key="param">{{ paramLabels[param] || param }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row">
          <td class="qc-grid-row-label">{{ row }}</td>
          <td v-for="param in parameters" :key="param">
            <span class="qc-cell" :class="cell(row, param).kelas" :title="title(row, param)">{{ cell(row, param).teks }}</span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
