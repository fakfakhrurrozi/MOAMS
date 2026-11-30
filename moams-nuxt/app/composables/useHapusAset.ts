/**
 * Hapus aset (khusus Superadmin dan Admin): tampilkan dampaknya, minta pengguna mengetik
 * kode aset, lalu hapus. Mengembalikan true bila aset terhapus.
 */
export function useHapusAset() {
  const { confirmDialog } = useConfirmDialog()
  const menghapus = ref(false)
  const galat = ref('')

  async function hapusAset(id: string) {
    galat.value = ''
    try {
      const dampak = await $fetch<any>(`/api/assets/${id}/dampak-hapus`)
      if (!await confirmDialog(dampakHapusAset(dampak))) return false
      menghapus.value = true
      await $fetch(`/api/assets/${id}`, { method: 'DELETE', query: { konfirmasi: dampak.code } })
      // Daftar aset, katalog, dan ringkasan dimuat ulang saat halaman berikutnya dibuka.
      clearNuxtData()
      return true
    } catch (error: any) {
      galat.value = error?.data?.statusMessage || error?.statusMessage || 'Aset gagal dihapus'
      return false
    } finally {
      menghapus.value = false
    }
  }

  return { hapusAset, menghapus, galat }
}
