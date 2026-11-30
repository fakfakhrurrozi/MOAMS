<script setup lang="ts">
import { LABEL_PERAN } from '~~/shared/peran'
import { Copy, PlugZap, RefreshCw, Save, ShieldOff, Trash2, UserPlus } from 'lucide-vue-next'

definePageMeta({ layout: 'admin', middleware: 'superadmin' })

type Tingkat = 'BACA' | 'TULIS' | 'PENUH'
interface AksesBaris { username: string; tingkat: Tingkat; aktif: boolean; nama?: string; role?: string; userAktif?: boolean; tingkatEfektif?: Tingkat; ditambahkanOleh?: string; ditambahkanPada?: string }

const { confirmDialog } = useConfirmDialog()
const { data, refresh, error: muatError } = await useFetch<any>('/api/admin/mcp')

const form = reactive({
  aktif: true,
  pengguna: [] as AksesBaris[],
  klien: { claude: true, chatgpt: false, redirectTambahan: '' },
  batasMassal: 50,
  simpanLogHari: 180
})
const tambahUser = ref('')
const menyimpan = ref(false)
const pesan = ref('')
const galat = ref('')

function isiForm() {
  const p = data.value?.pengaturan
  if (!p) return
  form.aktif = p.aktif
  form.pengguna = p.pengguna.map((item: AksesBaris) => ({ ...item }))
  form.klien.claude = p.klien.claude
  form.klien.chatgpt = p.klien.chatgpt
  form.klien.redirectTambahan = (p.klien.redirectTambahan || []).join('\n')
  form.batasMassal = p.batasMassal
  form.simpanLogHari = p.simpanLogHari
}
watch(data, isiForm, { immediate: true })

const TINGKAT_LABEL: Record<Tingkat, string> = { BACA: 'Baca saja', TULIS: 'Baca & tulis', PENUH: 'Penuh (+ hapus & massal)' }
const roleLabel: Record<string, string> = LABEL_PERAN

function batasRole(role?: string): Tingkat {
  return role === 'SUPERADMIN' ? 'PENUH' : role === 'PUBLIC' ? 'BACA' : 'TULIS'
}
function efektif(item: AksesBaris): Tingkat {
  const urut: Tingkat[] = ['BACA', 'TULIS', 'PENUH']
  return urut[Math.min(urut.indexOf(item.tingkat), urut.indexOf(batasRole(item.role)))]!
}

const calonUser = computed(() => (data.value?.users || []).filter((u: any) => u.active && !form.pengguna.some(p => p.username === u.username)))

// Tambah dan Keluarkan langsung disimpan ke server (bukan hanya ke formulir), lalu baris tersimpan
// ikut diperbarui tanpa memuat ulang seluruh formulir, supaya isian lain yang belum disimpan tidak hilang.
const memprosesUser = ref('')
function catatTersimpan(item: AksesBaris | null, username: string) {
  const tersimpan = data.value?.pengaturan?.pengguna
  if (!Array.isArray(tersimpan)) return
  const sisa = tersimpan.filter((p: AksesBaris) => p.username !== username)
  data.value.pengaturan.pengguna = item ? [...sisa, { ...item }] : sisa
}
async function tambah() {
  const user = (data.value?.users || []).find((u: any) => u.username === tambahUser.value)
  if (!user) return
  memprosesUser.value = user.username
  pesan.value = ''
  galat.value = ''
  try {
    const r: any = await $fetch('/api/admin/mcp/pengguna', { method: 'POST', body: { username: user.username, aksi: 'tambah' } })
    const baris: AksesBaris = { ...r.pengguna, nama: user.name, role: user.role, userAktif: user.active }
    form.pengguna = [...form.pengguna.filter(p => p.username !== user.username), baris]
    catatTersimpan(baris, user.username)
    tambahUser.value = ''
    pesan.value = `${user.name} (${user.username}) ditambahkan dan tersimpan. Pengguna ini sekarang bisa menghubungkan connector MOAMS.`
    await muatLog()
  } catch (error: any) {
    galat.value = error?.data?.statusMessage || `Gagal menambahkan ${user.username}.`
  } finally {
    memprosesUser.value = ''
  }
}

async function hapusAkses(item: AksesBaris) {
  if (!await confirmDialog({
    title: `Keluarkan ${item.username} dari MCP?`,
    message: 'Pengguna ini langsung tidak bisa memakai connector MOAMS dari Claude/ChatGPT. Akun MOAMS-nya tidak terpengaruh.',
    tone: 'warning', confirmLabel: 'Keluarkan', ketik: item.username
  })) return
  memprosesUser.value = item.username
  pesan.value = ''
  galat.value = ''
  try {
    await $fetch('/api/admin/mcp/pengguna', { method: 'POST', body: { username: item.username, aksi: 'keluarkan' } })
    form.pengguna = form.pengguna.filter(p => p.username !== item.username)
    catatTersimpan(null, item.username)
    pesan.value = `${item.username} dikeluarkan dari MCP.`
    await muatLog()
  } catch (error: any) {
    galat.value = error?.data?.statusMessage || `Gagal mengeluarkan ${item.username}.`
  } finally {
    memprosesUser.value = ''
  }
}

/** Perubahan di formulir yang belum disimpan (tingkat akses, status, klien, batas). */
const ringkasForm = () => JSON.stringify({
  aktif: form.aktif,
  pengguna: [...form.pengguna].sort((a, b) => a.username.localeCompare(b.username)).map(p => [p.username, p.tingkat, p.aktif]),
  klien: [form.klien.claude, form.klien.chatgpt, form.klien.redirectTambahan.split(/\s+/).filter(Boolean)],
  batas: [Number(form.batasMassal), Number(form.simpanLogHari)]
})
const ringkasTersimpan = () => {
  const p = data.value?.pengaturan
  if (!p) return ''
  return JSON.stringify({
    aktif: p.aktif,
    pengguna: [...p.pengguna].sort((a: AksesBaris, b: AksesBaris) => a.username.localeCompare(b.username)).map((x: AksesBaris) => [x.username, x.tingkat, x.aktif]),
    klien: [p.klien.claude, p.klien.chatgpt, p.klien.redirectTambahan || []],
    batas: [Number(p.batasMassal), Number(p.simpanLogHari)]
  })
}
const belumDisimpan = computed(() => !!data.value?.pengaturan && ringkasForm() !== ringkasTersimpan())
function jagaTinggal(e: BeforeUnloadEvent) {
  if (!belumDisimpan.value) return
  e.preventDefault()
  e.returnValue = ''
}
onMounted(() => window.addEventListener('beforeunload', jagaTinggal))
onBeforeUnmount(() => window.removeEventListener('beforeunload', jagaTinggal))
onBeforeRouteLeave(async () => {
  if (!belumDisimpan.value) return true
  return await confirmDialog({
    title: 'Tinggalkan tanpa menyimpan?',
    message: 'Perubahan tingkat akses, status, klien, atau batas MCP belum disimpan dan akan hilang.',
    tone: 'warning', confirmLabel: 'Tinggalkan'
  })
})

async function simpan() {
  const penuh = form.pengguna.filter(p => p.aktif && efektif(p) === 'PENUH').map(p => p.username)
  if (!await confirmDialog({
    title: 'Simpan pengaturan MCP?',
    message: form.aktif ? 'Perubahan langsung berlaku untuk pemanggilan berikutnya dari Claude/ChatGPT.' : 'MCP akan DINONAKTIFKAN: semua connector berhenti bekerja sampai diaktifkan lagi.',
    details: [
      `${form.pengguna.filter(p => p.aktif).length} user aktif.`,
      penuh.length ? `Akses PENUH (hapus & aksi massal): ${penuh.join(', ')}.` : 'Tidak ada user dengan akses PENUH.',
      `Klien: ${[form.klien.claude && 'Claude', form.klien.chatgpt && 'ChatGPT'].filter(Boolean).join(', ') || 'tidak ada'}${form.klien.redirectTambahan.trim() ? ' + redirect tambahan' : ''}.`
    ],
    tone: form.aktif ? 'primary' : 'warning', confirmLabel: 'Simpan'
  })) return
  menyimpan.value = true
  pesan.value = ''
  galat.value = ''
  try {
    await $fetch('/api/admin/mcp', {
      method: 'PUT',
      body: {
        aktif: form.aktif,
        pengguna: form.pengguna.map(({ username, tingkat, aktif, ditambahkanOleh, ditambahkanPada }) => ({ username, tingkat, aktif, ditambahkanOleh, ditambahkanPada })),
        klien: { claude: form.klien.claude, chatgpt: form.klien.chatgpt, redirectTambahan: form.klien.redirectTambahan.split(/\s+/).filter(Boolean) },
        batasMassal: form.batasMassal,
        simpanLogHari: form.simpanLogHari
      }
    })
    pesan.value = 'Pengaturan MCP tersimpan.'
    await refresh()
    await muatLog()
  } catch (error: any) {
    galat.value = error?.data?.statusMessage || 'Pengaturan gagal disimpan.'
  } finally {
    menyimpan.value = false
  }
}

async function cabut(username?: string) {
  if (!await confirmDialog({
    title: username ? `Cabut semua koneksi ${username}?` : 'Cabut SEMUA koneksi MCP?',
    message: username
      ? `Claude/ChatGPT milik ${username} harus login MOAMS ulang lewat connector. Akses user tetap terdaftar.`
      : 'Semua user harus menghubungkan ulang connector. Tautan unggah/unduh yang masih berlaku ikut batal.',
    tone: 'warning', confirmLabel: 'Cabut'
  })) return
  galat.value = ''
  try {
    await $fetch('/api/admin/mcp/cabut', { method: 'POST', body: { username } })
    pesan.value = username ? `Koneksi ${username} dicabut.` : 'Semua koneksi dicabut.'
    await refresh()
    await muatLog()
  } catch (error: any) {
    galat.value = error?.data?.statusMessage || 'Gagal mencabut koneksi.'
  }
}

async function salin(teks: string) {
  try {
    await navigator.clipboard.writeText(teks)
    pesan.value = 'Disalin.'
  } catch {
    galat.value = 'Tidak dapat menyalin; salin manual.'
  }
}

// ---------- Log ----------
const filter = reactive({ username: '', jenis: '', status: '', tool: '', dari: '', sampai: '', q: '', halaman: 1 })
const log = ref<{ total: number; halaman: number; perHalaman: number; items: any[] }>({ total: 0, halaman: 1, perHalaman: 50, items: [] })
const memuatLog = ref(false)
const terbuka = ref<number | null>(null)

async function muatLog() {
  memuatLog.value = true
  try {
    const query = Object.fromEntries(Object.entries(filter).filter(([, v]) => v !== '' && v !== null))
    log.value = await $fetch<any>('/api/admin/mcp/log' as string, { query: { ...query, perHalaman: 50 } })
  } catch (error: any) {
    galat.value = error?.data?.statusMessage || 'Log gagal dimuat.'
  } finally {
    memuatLog.value = false
  }
}
function cariLog() {
  filter.halaman = 1
  muatLog()
}
onMounted(muatLog)

const jumlahHalaman = computed(() => Math.max(1, Math.ceil(log.value.total / log.value.perHalaman)))
const waktu = (iso: string) => new Date(iso).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
const JENIS_LABEL: Record<string, string> = { TOOL: 'Tool', LOGIN: 'Login', IZIN: 'Izin', TOKEN: 'Token', KLIEN: 'Registrasi', UNGGAH: 'Unggah', UNDUH: 'Unduh', TOLAK: 'Ditolak', ADMIN: 'Admin' }
const AKSES_LABEL: Record<string, string> = { baca: 'Baca', tulis: 'Tulis', hapus: 'Penuh', massal: 'Penuh' }
</script>

<template>
  <section class="admin-page-header">
    <div>
      <h1>MCP Connector</h1>
      <p>Akses MOAMS dari Claude dan ChatGPT: siapa yang boleh, sampai tingkat apa, klien mana, serta log setiap aktivitas.</p>
    </div>
  </section>

  <p v-if="muatError" class="alert access-message">{{ (muatError.data as any)?.statusMessage || 'Data MCP gagal dimuat.' }}</p>
  <p v-if="galat" class="alert access-message">{{ galat }}</p>
  <p v-if="pesan" class="success-alert access-message">{{ pesan }}</p>

  <template v-if="data">
    <section class="form-panel mcp-status">
      <div class="panel-heading"><h2><PlugZap />Status</h2></div>
      <div class="mcp-status-grid">
        <div>
          <span class="muted">Infrastruktur server</span>
          <strong :class="data.infrastruktur.siap ? 'pill-ok' : 'pill-off'">{{ data.infrastruktur.siap ? 'Siap' : 'Belum siap' }}</strong>
          <small v-if="!data.infrastruktur.saklarEnv">NUXT_MCP_AKTIF=true belum diisi di .env.moams</small>
          <small v-else-if="!data.infrastruktur.secretAda">NUXT_MCP_TOKEN_SECRET belum diisi (≥ 32 karakter)</small>
        </div>
        <div>
          <span class="muted">Connector</span>
          <label class="switch-control"><input v-model="form.aktif" type="checkbox" /><span>{{ form.aktif ? 'Aktif' : 'Nonaktif' }}</span></label>
        </div>
        <div class="mcp-url">
          <span class="muted">URL connector (tempel di Claude/ChatGPT)</span>
          <div><code>{{ data.infrastruktur.urlConnector }}</code><button class="icon-button" type="button" title="Salin" @click="salin(data.infrastruktur.urlConnector)"><Copy /></button></div>
        </div>
      </div>
    </section>

    <section class="form-panel">
      <div class="panel-heading"><h2>Akses Pengguna</h2></div>
      <p class="muted mcp-catatan">
        Tingkat akses dibatasi peran MOAMS: <b>Public</b> maksimal Baca, <b>Admin</b>, <b>UPT</b>, dan <b>Teknisi</b> maksimal Baca &amp; tulis,
        <b>Penuh</b> (hapus data dan aksi massal) hanya berlaku untuk <b>Superadmin</b>. Pengguna yang ditambahkan
        atau dikeluarkan langsung tersimpan; perubahan tingkat dan status perlu disimpan dengan tombol Simpan pengaturan.
      </p>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Pengguna</th><th>Role MOAMS</th><th>Tingkat MCP</th><th>Berlaku</th><th>Status</th><th>Aksi</th></tr></thead>
          <tbody>
            <tr v-for="item in form.pengguna" :key="item.username">
              <td><strong>{{ item.username }}</strong><small class="cell-sub">{{ item.nama }}</small></td>
              <td>{{ roleLabel[item.role || ''] || item.role || '-' }}<small v-if="item.userAktif === false" class="cell-sub">Akun MOAMS nonaktif</small></td>
              <td>
                <select v-model="item.tingkat">
                  <option v-for="(label, key) in TINGKAT_LABEL" :key="key" :value="key">{{ label }}</option>
                </select>
              </td>
              <td><span :class="efektif(item) === item.tingkat ? '' : 'mcp-dibatasi'">{{ TINGKAT_LABEL[efektif(item)] }}</span></td>
              <td><label class="switch-control"><input v-model="item.aktif" type="checkbox" /><span>{{ item.aktif ? 'Aktif' : 'Nonaktif' }}</span></label></td>
              <td>
                <div class="row-actions">
                  <button class="icon-button" type="button" title="Cabut koneksi aktif user ini" @click="cabut(item.username)"><ShieldOff /></button>
                  <button class="icon-button danger" type="button" title="Keluarkan dari MCP" :disabled="memprosesUser === item.username" @click="hapusAkses(item)"><Trash2 /></button>
                </div>
              </td>
            </tr>
            <tr v-if="!form.pengguna.length"><td colspan="6" class="muted">Belum ada user. Tambahkan user di bawah.</td></tr>
          </tbody>
        </table>
      </div>
      <div class="mcp-tambah">
        <select v-model="tambahUser">
          <option value="">Pilih user MOAMS…</option>
          <option v-for="u in calonUser" :key="u.username" :value="u.username">{{ u.name }} ({{ u.username }}, {{ roleLabel[u.role] }})</option>
        </select>
        <button class="button primary" type="button" :disabled="!tambahUser || !!memprosesUser" @click="tambah">
          <span v-if="memprosesUser && memprosesUser === tambahUser" class="putar" aria-hidden="true" /><UserPlus v-else />Tambahkan ke MCP
        </button>
      </div>
    </section>

    <section class="form-panel">
      <div class="panel-heading"><h2>Klien &amp; Batas</h2></div>
      <div class="form-grid">
        <label class="switch-control"><input v-model="form.klien.claude" type="checkbox" /><span>Claude (claude.ai, desktop, HP)</span></label>
        <label class="switch-control"><input v-model="form.klien.chatgpt" type="checkbox" /><span>ChatGPT</span></label>
        <label class="span-2">
          <span>Redirect URI tambahan (klien MCP lain, satu per baris, harus https)</span>
          <textarea v-model="form.klien.redirectTambahan" rows="2" placeholder="https://contoh-klien/oauth/callback"></textarea>
        </label>
        <label>
          <span>Batas item per aksi massal</span>
          <input v-model.number="form.batasMassal" type="number" min="1" :max="data.batasMassalMaks" />
        </label>
        <label>
          <span>Masa simpan log (hari)</span>
          <input v-model.number="form.simpanLogHari" type="number" min="30" max="730" />
        </label>
      </div>
      <details class="mcp-detail">
        <summary>Alamat redirect yang diizinkan</summary>
        <p class="muted">Claude: <code v-for="u in data.redirect.claude" :key="u">{{ u }}</code></p>
        <p class="muted">ChatGPT: <code v-for="u in data.redirect.chatgpt" :key="u">{{ u }}</code></p>
      </details>
      <div class="form-actions" :class="{ 'mcp-belum-simpan': belumDisimpan }">
        <span v-if="belumDisimpan" class="mcp-penanda" role="status">Ada perubahan yang belum disimpan.</span>
        <button class="button primary" type="button" :disabled="menyimpan || !belumDisimpan" @click="simpan"><span v-if="menyimpan" class="putar" aria-hidden="true" /><Save v-else />{{ menyimpan ? 'Menyimpan...' : 'Simpan pengaturan' }}</button>
      </div>
    </section>

    <section class="form-panel">
      <div class="panel-heading">
        <h2>Koneksi 30 Hari Terakhir</h2>
        <button class="button ghost" type="button" @click="cabut()"><ShieldOff />Cabut semua koneksi</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Pengguna</th><th>Klien</th><th>Terakhir aktif</th><th>Pemanggilan tool</th><th>Gagal</th></tr></thead>
          <tbody>
            <tr v-for="k in data.koneksi" :key="`${k.username}-${k.klien}`">
              <td>{{ k.username }}</td><td>{{ k.klien }}</td><td>{{ waktu(k.terakhir) }}</td><td>{{ k.panggilan }}</td><td>{{ k.gagal }}</td>
            </tr>
            <tr v-if="!data.koneksi.length"><td colspan="5" class="muted">Belum ada aktivitas.</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="form-panel">
      <div class="panel-heading">
        <h2>Log Aktivitas</h2>
        <button class="button ghost" type="button" :disabled="memuatLog" @click="muatLog"><RefreshCw />Muat ulang</button>
      </div>
      <form class="table-filters mcp-filter" @submit.prevent="cariLog">
        <select v-model="filter.username" @change="cariLog">
          <option value="">Semua user</option>
          <option v-for="u in data.users" :key="u.username" :value="u.username">{{ u.username }}</option>
        </select>
        <select v-model="filter.jenis" @change="cariLog">
          <option value="">Semua jenis</option>
          <option v-for="(label, key) in JENIS_LABEL" :key="key" :value="key">{{ label }}</option>
        </select>
        <select v-model="filter.tool" @change="cariLog">
          <option value="">Semua tool</option>
          <option v-for="t in data.tools" :key="t.name" :value="t.name">{{ t.name }}</option>
        </select>
        <select v-model="filter.status" @change="cariLog">
          <option value="">Semua status</option><option value="ok">Berhasil</option><option value="gagal">Gagal</option>
        </select>
        <input v-model="filter.dari" type="date" title="Dari tanggal" @change="cariLog" />
        <input v-model="filter.sampai" type="date" title="Sampai tanggal" @change="cariLog" />
        <input v-model="filter.q" type="search" placeholder="Cari di argumen/pesan" />
        <button class="button ghost" type="submit">Cari</button>
      </form>
      <div class="table-wrap">
        <table class="mcp-log">
          <thead><tr><th>Waktu</th><th>Jenis</th><th>Pengguna</th><th>Klien</th><th>Tool / aksi</th><th>Status</th><th>Durasi</th><th>Keterangan</th></tr></thead>
          <tbody>
            <template v-for="item in log.items" :key="item.id">
              <tr class="mcp-log-baris" @click="terbuka = terbuka === item.id ? null : item.id">
                <td>{{ waktu(item.waktu) }}</td>
                <td>{{ JENIS_LABEL[item.jenis] || item.jenis }}</td>
                <td>{{ item.username || '-' }}</td>
                <td>{{ item.klien || '-' }}</td>
                <td><code>{{ item.tool }}</code><span v-if="item.aksi" class="cell-sub">{{ item.aksi }}</span></td>
                <td><span :class="item.ok ? 'pill-ok' : 'pill-off'">{{ item.ok ? 'OK' : 'Gagal' }}</span></td>
                <td>{{ item.durasiMs ? `${item.durasiMs} ms` : '' }}</td>
                <td class="mcp-ket">{{ item.pesan }}</td>
              </tr>
              <tr v-if="terbuka === item.id" class="mcp-log-detail">
                <td colspan="8">
                  <div><b>Argumen:</b> <code>{{ item.argumen || '-' }}</code></div>
                  <div v-if="item.ip"><b>IP:</b> {{ item.ip }}</div>
                </td>
              </tr>
            </template>
            <SkeletonBarisTabel v-if="memuatLog && !log.items.length" :baris="5" :kolom="8" />
            <tr v-else-if="!log.items.length"><td colspan="8" class="muted">Tidak ada log.</td></tr>
          </tbody>
        </table>
      </div>
      <div class="mcp-halaman">
        <span class="muted">{{ log.total }} entri · halaman {{ log.halaman }} dari {{ jumlahHalaman }}</span>
        <button class="button ghost" type="button" :disabled="filter.halaman <= 1" @click="filter.halaman--; muatLog()">Sebelumnya</button>
        <button class="button ghost" type="button" :disabled="filter.halaman >= jumlahHalaman" @click="filter.halaman++; muatLog()">Berikutnya</button>
      </div>
    </section>

    <section class="form-panel">
      <details class="mcp-detail">
        <summary>Daftar tool ({{ data.tools.length }}) dan tingkat yang dibutuhkan</summary>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Tool</th><th>Fungsi</th><th>Tingkat minimal</th></tr></thead>
            <tbody>
              <tr v-for="t in data.tools" :key="t.name"><td><code>{{ t.name }}</code></td><td>{{ t.title }}</td><td>{{ AKSES_LABEL[t.akses] }}</td></tr>
            </tbody>
          </table>
        </div>
        <p class="muted">Tool modul (kalibrasi, dokumen, suku cadang, portable, laporan kapal) tampil untuk tingkat Baca, tetapi aksi tulisnya butuh Baca &amp; tulis dan aksi hapusnya butuh Penuh.</p>
      </details>
    </section>
  </template>
</template>

<style scoped>
.mcp-status-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; align-items: start; }
.mcp-status-grid > div { display: flex; flex-direction: column; gap: 6px; }
.mcp-status-grid small { color: var(--th-warn-text, #b45309); font-size: 12px; }
.mcp-url div { display: flex; gap: 8px; align-items: center; }
.mcp-url code { overflow-wrap: anywhere; background: var(--th-surface-3, #f1f5f9); padding: 6px 8px; border-radius: 6px; font-size: 13px; }
.panel-heading h2 { display: flex; align-items: center; gap: 8px; }
.panel-heading h2 svg { width: 18px; height: 18px; }
.pill-ok, .pill-off { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; width: fit-content; }
.pill-ok { background: var(--th-tint-ok, #dcfce7); color: var(--th-ok-text, #166534); }
.pill-off { background: var(--th-tint-danger, #fee2e2); color: var(--th-danger-text, #991b1b); }
.mcp-catatan { margin: 0 0 12px; font-size: 13px; }
.mcp-dibatasi { color: var(--th-warn-text, #b45309); }
.mcp-tambah { display: flex; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
.mcp-belum-simpan { position: sticky; bottom: 12px; z-index: 5; padding: 10px 12px; background: var(--th-tint-warn, #fffbeb); border: 1px solid var(--warning, #d97706); border-radius: 8px; }
.mcp-penanda { margin-right: auto; color: var(--th-warn-text, #92400e); font-weight: 600; align-self: center; }
.mcp-tambah select { min-width: 260px; flex: 1; max-width: 480px; }
.mcp-detail { margin-top: 12px; }
.mcp-detail summary { cursor: pointer; font-weight: 600; }
.mcp-detail code { display: inline-block; margin: 2px 6px 2px 0; background: var(--th-surface-3, #f1f5f9); padding: 2px 6px; border-radius: 4px; overflow-wrap: anywhere; }
.mcp-filter { flex-wrap: wrap; gap: 8px; }
.mcp-filter select, .mcp-filter input { max-width: 200px; }
.mcp-log-baris { cursor: pointer; }
.mcp-log-detail td { background: var(--th-surface-2, #f8fafc); font-size: 12px; }
.mcp-log-detail code { white-space: pre-wrap; overflow-wrap: anywhere; }
.mcp-ket { max-width: 380px; overflow-wrap: anywhere; font-size: 13px; }
.mcp-halaman { display: flex; gap: 8px; align-items: center; justify-content: flex-end; margin-top: 10px; flex-wrap: wrap; }
.icon-button.danger { color: #d03b3b; }
@media (max-width: 720px) {
  .mcp-filter select, .mcp-filter input { max-width: none; width: 100%; }
}
</style>
