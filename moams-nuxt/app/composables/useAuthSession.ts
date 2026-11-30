import type { Peran } from '~~/shared/peran'

interface SessionUser {
  username: string
  name: string
  role: Peran
  active: boolean
  createdAt: string
}

export function useAuthSession() {
  const user = useState<SessionUser | null | undefined>('moams-auth-user', () => undefined)
  const loading = useState('moams-auth-loading', () => false)

  async function loadUser(force = false) {
    if (!force && user.value !== undefined) return user.value
    if (loading.value) return user.value
    loading.value = true
    try {
      const response = import.meta.server
        ? await useRequestFetch()<{ user: SessionUser | null }>('/api/auth/me')
        : await $fetch<{ user: SessionUser | null }>('/api/auth/me')
      user.value = response.user
      return user.value
    } finally {
      loading.value = false
    }
  }

  function setUser(nextUser: SessionUser | null) {
    user.value = nextUser
  }

  return { user, loading, loadUser, setUser }
}
