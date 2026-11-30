import { requireIzin } from '../../utils/auth'
import { catatAudit, idBaru, insidenStore, nomorKasusBaru, type KasusInsiden } from '../../utils/insiden-store'
import { validasiKasus } from '../../utils/insiden-validasi'

export default defineEventHandler(async (event) => {
  const user = await requireIzin(event, 'laporan.ubah')
  const data = validasiKasus(await readBody(event))
  const sekarang = new Date().toISOString()
  let kasus!: KasusInsiden
  await insidenStore.update((isi) => {
    kasus = {
      id: idBaru(),
      nomor: nomorKasusBaru(isi, new Date(data.waktuUtc).getUTCFullYear()),
      ...data,
      arsip: false,
      dibuatOleh: user.username,
      dibuatPada: sekarang,
      diubahOleh: user.username,
      diubahPada: sekarang
    }
    isi.kasus.push(kasus)
    catatAudit(isi, { oleh: user.username, aksi: 'KASUS_DIBUAT', target: kasus.id, detail: { nomor: kasus.nomor } })
  })
  return { kasus }
})
