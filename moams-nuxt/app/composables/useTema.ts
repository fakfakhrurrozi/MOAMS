/**
 * Tema tampilan MOAMS: Terang (bawaan) atau Gelap.
 * Pilihan disimpan di cookie `moams-tema` (dibaca skrip kecil di <head> sebelum
 * halaman digambar, agar tidak berkedip) dan berlaku per browser.
 */
export type PilihanTema = 'terang' | 'gelap'

export const COOKIE_TEMA = 'moams-tema'

export function terapkanTema(pilihan: PilihanTema) {
  if (import.meta.server) return
  const gelap = pilihan === 'gelap'
  document.documentElement.dataset.theme = gelap ? 'dark' : 'light'
  window.dispatchEvent(new CustomEvent('moams-tema', { detail: { gelap } }))
}

export function useTema() {
  const cookie = useCookie<string>(COOKIE_TEMA, { default: () => 'terang', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', path: '/' })
  // Nilai lama "sistem" (versi sebelumnya) diperlakukan sebagai terang.
  const pilihan = useState<PilihanTema>('moams-tema', () => (cookie.value === 'gelap' ? 'gelap' : 'terang'))
  function pilih(nilai: PilihanTema) {
    pilihan.value = nilai
    cookie.value = nilai
    terapkanTema(nilai)
  }
  function ganti() {
    pilih(pilihan.value === 'gelap' ? 'terang' : 'gelap')
  }
  return { pilihan, pilih, ganti }
}
