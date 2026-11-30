/**
 * Menyalakan kerangka pemuatan (skeleton) selama halaman tujuan masih mengambil data.
 * Ditunda 120 ms supaya perpindahan yang cepat tidak berkedip.
 */
export default defineNuxtPlugin((nuxtApp) => {
  const { memuat, tujuan } = useNavigasiMemuat()
  const router = useRouter()
  let tunda: ReturnType<typeof setTimeout> | undefined
  let pengaman: ReturnType<typeof setTimeout> | undefined

  const selesai = () => {
    clearTimeout(tunda)
    clearTimeout(pengaman)
    memuat.value = false
  }

  router.beforeEach((to, from) => {
    if (to.path !== from.path) tujuan.value = to.path
  })
  nuxtApp.hook('page:start', () => {
    clearTimeout(tunda)
    tunda = setTimeout(() => { memuat.value = true }, 120)
    // Pengaman: kerangka tidak boleh tertinggal bila halaman gagal dimuat tanpa memicu page:finish.
    clearTimeout(pengaman)
    pengaman = setTimeout(selesai, 60_000)
  })
  nuxtApp.hook('page:finish', selesai)
  nuxtApp.hook('app:error', selesai)
  router.onError(selesai)
})
