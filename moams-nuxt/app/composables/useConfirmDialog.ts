/**
 * Dialog konfirmasi bersama (dipasang sekali di app.vue lewat <ConfirmDialog />).
 * Dipakai untuk tindakan yang dampaknya besar: menghapus, membuang perubahan
 * yang belum disimpan, atau menyimpan perubahan yang ikut mengubah data lain.
 *
 *   const { confirmDialog } = useConfirmDialog()
 *   if (!await confirmDialog({ title: 'Hapus maintenance?', details: ['3 foto ikut terhapus'], tone: 'danger', confirmLabel: 'Hapus' })) return
 */
export interface ConfirmOptions {
  title: string
  message?: string
  /** Rincian dampak, ditampilkan sebagai daftar. */
  details?: string[]
  confirmLabel?: string
  cancelLabel?: string
  /** danger = merah (hapus/buang), warning = kuning (berdampak), primary = biru. */
  tone?: 'danger' | 'warning' | 'primary'
  /** Bila diisi, tombol setuju baru aktif setelah pengguna mengetik teks ini persis (mis. kode aset). */
  ketik?: string
}

interface ConfirmState extends ConfirmOptions {
  open: boolean
}

let penyelesai: ((value: boolean) => void) | null = null

export function useConfirmDialog() {
  const state = useState<ConfirmState>('confirm-dialog', () => ({ open: false, title: '' }))

  function confirmDialog(options: ConfirmOptions): Promise<boolean> {
    if (import.meta.server) return Promise.resolve(false)
    // Dialog sebelumnya yang belum dijawab dianggap dibatalkan.
    penyelesai?.(false)
    state.value = { tone: 'warning', confirmLabel: 'Lanjutkan', cancelLabel: 'Batal', ...options, open: true }
    return new Promise<boolean>((resolve) => { penyelesai = resolve })
  }

  function answer(value: boolean) {
    state.value = { ...state.value, open: false }
    const selesai = penyelesai
    penyelesai = null
    selesai?.(value)
  }

  return { confirmState: state, confirmDialog, answerConfirm: answer }
}

/**
 * Penjaga perubahan yang belum disimpan: meminta konfirmasi sebelum pindah
 * halaman (menu, tombol kembali) dan memunculkan peringatan bawaan peramban
 * saat halaman dimuat ulang/ditutup. `izinkanKeluar()` dipanggil sesudah
 * menyimpan atau sesudah pengguna menyetujui pembatalan.
 */
export function useUnsavedChangesGuard(isDirty: () => boolean, pesan = 'Perubahan yang belum disimpan akan hilang.') {
  const { confirmDialog } = useConfirmDialog()
  const bebas = ref(false)

  const perluTanya = () => !bebas.value && isDirty()

  onBeforeRouteLeave(async (to, from) => {
    // Hanya pindah halaman (path berbeda); perubahan query di halaman yang sama ditangani komponennya.
    if (to.path === from.path || !perluTanya()) return true
    return await confirmDialog({
      title: 'Tinggalkan halaman ini?',
      message: pesan,
      tone: 'danger',
      confirmLabel: 'Buang perubahan & keluar',
      cancelLabel: 'Tetap di halaman ini'
    })
  })

  function sebelumTutup(event: BeforeUnloadEvent) {
    if (!perluTanya()) return
    event.preventDefault()
    event.returnValue = ''
  }
  onMounted(() => window.addEventListener('beforeunload', sebelumTutup))
  onBeforeUnmount(() => window.removeEventListener('beforeunload', sebelumTutup))

  return {
    izinkanKeluar: () => { bebas.value = true },
    jagaLagi: () => { bebas.value = false }
  }
}

/** Ringkasan JSON yang stabil untuk membandingkan isi form sebelum dan sesudah. */
export function snapshotForm(value: unknown) {
  return JSON.stringify(value, (_key, item) => (item instanceof File ? `${item.name}:${item.size}` : item))
}
