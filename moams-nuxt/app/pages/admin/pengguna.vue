<script setup lang="ts">
import { Check, KeyRound, Minus, Save, Trash2, UserPlus } from 'lucide-vue-next'
import { DAFTAR_PERAN, IZIN_PERAN, KETERANGAN_PERAN, LABEL_PERAN, type Izin, type Peran } from '~~/shared/peran'

definePageMeta({ layout: 'admin', middleware: 'superadmin' })

const { user } = useAuthSession()
const { data: users, refresh: refreshUsers } = await useFetch<any[]>('/api/users')
const createForm = reactive({ username: '', name: '', password: '', role: 'TEKNISI' as Peran })
const drafts = reactive<Record<string, { name: string; role: Peran; active: boolean }>>({})
const resetUsername = ref('')
const resetPassword = ref('')
const userSaving = ref(false)
const userError = ref('')
const userSuccess = ref('')
const userSearch = ref('')

const roleLabels: Record<string, string> = LABEL_PERAN
// Urutan dari hak terluas ke tersempit, untuk pilihan role.
const pilihanPeran = DAFTAR_PERAN

// Tabel ringkasan hak tiap peran (sumber: shared/peran.ts, sama dengan yang diperiksa server).
const barisHak: { izin: Izin | 'admin'; label: string }[] = [
  { izin: 'maintenance.ubah', label: 'Input & ubah maintenance (termasuk ganti sensor, pemakaian suku cadang)' },
  { izin: 'kalibrasi.ubah', label: 'Input & ubah kalibrasi' },
  { izin: 'portable.pakai', label: 'Catat penggunaan alat portable' },
  { izin: 'aset.ubah', label: 'Tambah & ubah data aset (termasuk foto portable)' },
  { izin: 'dokumen.ubah', label: 'Unggah & ubah dokumen' },
  { izin: 'sukucadang.ubah', label: 'Kelola suku cadang & transaksi stok' },
  { izin: 'laporan.ubah', label: 'Laporan kecelakaan kapal' },
  { izin: 'hapus', label: 'Hapus data (aset, maintenance, kalibrasi, dokumen, dll.)' },
  { izin: 'admin', label: 'Kelola pengguna, master data, template, dan MCP' }
]
function punya(peran: Peran, izin: Izin | 'admin') {
  return izin === 'admin' ? peran === 'SUPERADMIN' : IZIN_PERAN[izin].includes(peran)
}
const filteredUsers = computed(() => {
  const kata = userSearch.value.trim().toLowerCase()
  return (users.value || []).filter(account => !kata || `${account.username} ${account.name} ${roleLabels[account.role]}`.toLowerCase().includes(kata))
})

watchEffect(() => {
  for (const account of users.value || []) {
    if (!drafts[account.username]) drafts[account.username] = { name: account.name, role: account.role, active: account.active }
  }
})

async function createUser() {
  if (!await confirmDialog({
    title: `Tambah pengguna ${createForm.username}?`,
    message: `${createForm.name} dapat masuk ke MOAMS sebagai ${roleLabels[createForm.role]}.`,
    details: [`Akses: ${aksesRole[createForm.role]}.`, 'Sampaikan password awal kepada pengguna yang bersangkutan.'],
    tone: 'primary',
    confirmLabel: 'Ya, tambah',
    cancelLabel: 'Periksa lagi'
  })) return
  userSaving.value = true
  userError.value = ''
  userSuccess.value = ''
  try {
    await $fetch('/api/users', { method: 'POST', body: createForm })
    userSuccess.value = `Akun ${createForm.username} berhasil dibuat.`
    Object.assign(createForm, { username: '', name: '', password: '', role: 'TEKNISI' })
    await refreshUsers()
  } catch (error: any) {
    userError.value = error?.data?.statusMessage || 'Akun gagal dibuat.'
  } finally {
    userSaving.value = false
  }
}

const { confirmDialog } = useConfirmDialog()
const aksesRole: Record<string, string> = KETERANGAN_PERAN

async function deleteUser(username: string) {
  const akun = (users.value || []).find(item => item.username === username)
  if (!akun) return
  if (!await confirmDialog({
    title: `Hapus pengguna ${username}?`,
    message: `Akun ${akun.name} (${roleLabels[akun.role]}) dihapus permanen dan tidak dapat lagi masuk ke MOAMS.`,
    details: [
      'Catatan yang pernah dibuat pengguna ini (maintenance, kalibrasi, dokumen, dll.) tetap tersimpan.',
      'Akses MCP pengguna ini ikut dicabut.',
      'Bila hanya ingin memblokir sementara, nonaktifkan akunnya saja.'
    ],
    tone: 'danger',
    confirmLabel: 'Hapus pengguna',
    ketik: username
  })) return
  userError.value = ''
  userSuccess.value = ''
  try {
    await $fetch(`/api/users/${username}`, { method: 'DELETE' })
    delete drafts[username]
    if (resetUsername.value === username) resetUsername.value = ''
    userSuccess.value = `Akun ${username} berhasil dihapus.`
    await refreshUsers()
  } catch (error: any) {
    userError.value = error?.data?.statusMessage || 'Akun gagal dihapus.'
  }
}

async function updateUser(username: string) {
  const akun = (users.value || []).find(item => item.username === username)
  const draft = drafts[username]
  if (!draft) return
  const dampak: string[] = []
  if (akun && draft.role !== akun.role) dampak.push(`Role berubah dari ${roleLabels[akun.role]} menjadi ${roleLabels[draft.role]}: pengguna ini dapat ${aksesRole[draft.role]}.`)
  if (akun && akun.active && !draft.active) dampak.push('Akun dinonaktifkan: pengguna tidak dapat masuk ke MOAMS sampai diaktifkan kembali.')
  if (akun && !akun.active && draft.active) dampak.push('Akun diaktifkan kembali: pengguna dapat masuk ke MOAMS.')
  if (akun && draft.name !== akun.name) dampak.push(`Nama berubah dari "${akun.name}" menjadi "${draft.name}".`)
  if (!await confirmDialog({
    title: `Simpan perubahan akun ${username}?`,
    message: dampak.length ? undefined : 'Tidak ada yang berubah pada akun ini. Simpan tetap dilanjutkan?',
    details: dampak,
    tone: akun?.active && !draft.active ? 'danger' : dampak.length ? 'warning' : 'primary',
    confirmLabel: 'Ya, simpan',
    cancelLabel: 'Periksa lagi'
  })) return
  userError.value = ''
  userSuccess.value = ''
  try {
    await $fetch(`/api/users/${username}`, { method: 'PUT', body: drafts[username] })
    userSuccess.value = `Akses ${username} berhasil diperbarui.`
    await refreshUsers()
  } catch (error: any) {
    userError.value = error?.data?.statusMessage || 'Akses gagal diperbarui.'
  }
}

async function resetUserPassword() {
  if (!await confirmDialog({
    title: `Ganti password ${resetUsername.value}?`,
    message: 'Password lama langsung tidak berlaku. Sampaikan password baru kepada pengguna yang bersangkutan.',
    tone: 'warning',
    confirmLabel: 'Ganti password'
  })) return
  userError.value = ''
  userSuccess.value = ''
  try {
    await $fetch(`/api/users/${resetUsername.value}`, { method: 'PUT', body: { password: resetPassword.value } })
    userSuccess.value = `Password ${resetUsername.value} berhasil diperbarui.`
    resetUsername.value = ''
    resetPassword.value = ''
  } catch (error: any) {
    userError.value = error?.data?.statusMessage || 'Password gagal diperbarui.'
  }
}

function openPasswordReset(username: string) {
  resetUsername.value = username
  resetPassword.value = ''
  userError.value = ''
  userSuccess.value = ''
}
</script>

<template>
  <section class="admin-page-header">
    <div><h1>Pengguna & Akses</h1><p>Akun yang dapat masuk ke MOAMS beserta perannya. Hanya Superadmin yang dapat menambah, menghapus, dan mengatur peran pengguna.</p></div>
  </section>

  <section class="form-panel access-add-panel">
    <div class="panel-heading"><h2>Tambah Pengguna</h2></div>
    <form class="form-grid" @submit.prevent="createUser">
      <label><span>Username</span><input v-model.trim="createForm.username" autocomplete="off" required minlength="3" maxlength="40" /></label>
      <label><span>Nama Lengkap</span><input v-model.trim="createForm.name" required minlength="3" maxlength="100" /></label>
      <label><span>Password Awal</span><input v-model="createForm.password" type="password" autocomplete="new-password" required minlength="8" /></label>
      <label><span>Role</span><select v-model="createForm.role"><option v-for="peran in pilihanPeran" :key="peran" :value="peran">{{ roleLabels[peran] }}</option></select><small class="muted">{{ aksesRole[createForm.role] }}</small></label>
      <div class="form-actions span-2"><button class="button primary" type="submit" :disabled="userSaving"><span v-if="userSaving" class="putar" aria-hidden="true" /><UserPlus v-else />{{ userSaving ? 'Menyimpan...' : 'Tambah Pengguna' }}</button></div>
    </form>
  </section>

  <p v-if="userError" class="alert access-message">{{ userError }}</p>
  <p v-if="userSuccess" class="success-alert access-message">{{ userSuccess }}</p>

  <section v-if="resetUsername" class="password-reset-panel">
    <div><strong>Reset password</strong><span>{{ resetUsername }}</span></div>
    <label><span>Password Baru</span><input v-model="resetPassword" type="password" autocomplete="new-password" minlength="8" /></label>
    <button class="button primary" type="button" @click="resetUserPassword"><KeyRound />Simpan Password</button>
    <button class="button ghost" type="button" @click="resetUsername = ''">Batal</button>
  </section>

  <div class="table-filters master-search">
    <input v-model="userSearch" type="search" placeholder="Cari username, nama, atau role" />
    <span class="muted">{{ filteredUsers.length }} dari {{ users?.length || 0 }} pengguna</span>
  </div>
  <section class="table-wrap access-table">
    <table>
      <thead><tr><th>Pengguna</th><th>Username</th><th>Role</th><th>Status</th><th>Dibuat</th><th>Aksi</th></tr></thead>
      <tbody>
        <tr v-for="account in filteredUsers" :key="account.username">
          <td><input v-model.trim="drafts[account.username]!.name" :disabled="account.username === user?.username" /></td>
          <td><strong>{{ account.username }}</strong><small v-if="account.username === user?.username" class="current-user-label">Akun Anda</small></td>
          <td><select v-model="drafts[account.username]!.role" :disabled="account.username === user?.username"><option v-for="peran in pilihanPeran" :key="peran" :value="peran">{{ roleLabels[peran] }}</option></select></td>
          <td><label class="switch-control"><input v-model="drafts[account.username]!.active" type="checkbox" :disabled="account.username === user?.username" /><span>{{ drafts[account.username]!.active ? 'Aktif' : 'Nonaktif' }}</span></label></td>
          <td>{{ new Date(account.createdAt).toLocaleDateString('id-ID') }}</td>
          <td><div class="row-actions"><button class="icon-button" type="button" title="Simpan perubahan" @click="updateUser(account.username)"><Save /></button><button class="icon-button" type="button" title="Reset password" @click="openPasswordReset(account.username)"><KeyRound /></button><button v-if="account.username !== user?.username" class="icon-button danger-action" type="button" title="Hapus pengguna" @click="deleteUser(account.username)"><Trash2 /></button></div></td>
        </tr>
      </tbody>
    </table>
  </section>

  <section class="form-panel role-matrix-panel">
    <div class="panel-heading"><h2>Hak Akses per Peran</h2></div>
    <p class="muted">Semua peran dapat melihat data dan monitoring. UPT dan Teknisi tidak dapat menghapus data.</p>
    <div class="table-wrap">
      <table class="role-matrix">
        <thead><tr><th>Hak</th><th v-for="peran in pilihanPeran" :key="peran">{{ roleLabels[peran] }}</th></tr></thead>
        <tbody>
          <tr v-for="baris in barisHak" :key="baris.izin">
            <td>{{ baris.label }}</td>
            <td v-for="peran in pilihanPeran" :key="peran" class="role-matrix-cell">
              <Check v-if="punya(peran, baris.izin)" class="role-yes" :aria-label="`${roleLabels[peran]}: ya`" />
              <Minus v-else class="role-no" :aria-label="`${roleLabels[peran]}: tidak`" />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
