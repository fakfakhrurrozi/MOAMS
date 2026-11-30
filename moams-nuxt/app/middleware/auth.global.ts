export default defineNuxtRouteMiddleware(async (to) => {
  if (to.path === '/' || to.path === '/login') return
  // Modul Produk Satelit belum diaktifkan di server ini.
  if ((to.path === '/satelit' || to.path.startsWith('/satelit/') || to.path === '/admin/satelit')
    && String(useRuntimeConfig().public.satelitAktif) !== 'true') return navigateTo('/')
  // Produk Satelit boleh dibuka tanpa login bila NUXT_SATELIT_PUBLIC=true (keputusan K5).
  if ((to.path === '/satelit' || to.path.startsWith('/satelit/'))
    && String(useRuntimeConfig().public.satelitPublic) === 'true') return

  const { user, loadUser } = useAuthSession()
  await loadUser()

  if (!user.value) {
    return navigateTo('/login')
  }
})
