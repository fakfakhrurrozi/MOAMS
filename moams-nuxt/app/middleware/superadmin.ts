// Halaman admin hanya untuk Superadmin. Pengguna lain dikembalikan ke aplikasi.
export default defineNuxtRouteMiddleware(async () => {
  const { user, loadUser } = useAuthSession()
  await loadUser()
  if (!user.value) return navigateTo('/login')
  if (user.value.role !== 'SUPERADMIN') {
    throw createError({ statusCode: 403, statusMessage: 'Halaman admin hanya dapat diakses Superadmin', fatal: true })
  }
})
