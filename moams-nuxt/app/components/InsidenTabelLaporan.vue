<script setup lang="ts">
/** Tabel laporan (ringkasan eksekutif, lintasan satelit) dari layanan analisis, sama dengan tabel di DOCX. */
defineProps<{
  data: { judul: string; kolom: string[]; baris: Array<{ grup?: string; sel?: string[]; kosong?: boolean }> }
  nomor: number
}>()
</script>

<template>
  <figure class="tabel-laporan">
    <figcaption><strong>Tabel {{ nomor }}.</strong> {{ data.judul }}</figcaption>
    <div class="tabel-laporan-wrap">
      <table>
        <thead><tr><th v-for="k in data.kolom" :key="k">{{ k }}</th></tr></thead>
        <tbody>
          <template v-for="(b, i) in data.baris" :key="i">
            <tr v-if="b.grup" class="grup"><td :colspan="data.kolom.length">{{ b.grup }}</td></tr>
            <tr v-else :class="{ kosong: b.kosong }"><td v-for="(sel, j) in b.sel" :key="j">{{ sel }}</td></tr>
          </template>
        </tbody>
      </table>
    </div>
  </figure>
</template>

<style scoped>
.tabel-laporan { display: grid; gap: 6px; margin: 4px 0; }
.tabel-laporan figcaption { font-size: 12.5px; color: var(--th-text-2, #334155); }
.tabel-laporan-wrap { overflow-x: auto; border: 1px solid var(--line); border-radius: 6px; }
.tabel-laporan table { width: 100%; min-width: 640px; border-collapse: collapse; font-size: 12.5px; }
.tabel-laporan th { padding: 6px 8px; background: var(--th-tint-info, #dce8f5); color: var(--th-text, #1e293b); font-size: 12px; text-align: left; }
.tabel-laporan td { padding: 6px 8px; border-top: 1px solid var(--th-line, #e2e8f0); vertical-align: top; line-height: 1.4; }
.tabel-laporan td:first-child { font-weight: 700; }
.tabel-laporan tr.grup td { background: var(--th-surface-3, #f1f5f9); font-weight: 800; color: var(--th-text, #0f172a); }
.tabel-laporan tr.kosong td:not(:first-child) { color: var(--th-muted, #64748b); font-style: italic; }
</style>
