import { punyaIzin, type Izin } from '~~/shared/peran'

/** Hak akses pengguna yang sedang login (lihat shared/peran.ts). Server tetap memeriksa ulang. */
export function useIzin() {
  const { user } = useAuthSession()
  return { boleh: (izin: Izin) => punyaIzin(user.value?.role, izin) }
}
