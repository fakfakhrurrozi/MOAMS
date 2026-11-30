/**
 * Perkecil foto di browser sebelum diunggah (sisi terpanjang ≤ 1600 px, JPEG 85%), supaya
 * unggahan dari HP hemat kuota dan daftar Aloptama Portable cepat dimuat. Foto yang sudah
 * kecil, atau yang tidak dapat dibaca browser (mis. HEIC di selain Safari), dikirim apa adanya.
 */
export async function kompresFoto(file: File, sisiMaks = 1600, kualitas = 0.85): Promise<File> {
  if (!file.type.startsWith('image/') || /heic|heif/i.test(file.type)) return file
  try {
    const bitmap = await createImageBitmap(file)
    const skala = Math.min(1, sisiMaks / Math.max(bitmap.width, bitmap.height))
    if (skala === 1 && file.size <= 700 * 1024) {
      bitmap.close()
      return file
    }
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * skala)
    canvas.height = Math.round(bitmap.height * skala)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', kualitas))
    if (!blob || blob.size >= file.size) return file
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch {
    return file
  }
}

/** Unggah foto portable (dikompres dulu). Mengembalikan daftar foto terbaru. */
export async function unggahFotoPortable(assetId: string, files: File[]) {
  const body = new FormData()
  for (const file of files) body.append('photos', await kompresFoto(file))
  return await $fetch<any[]>(`/api/portable/${assetId}/foto`, { method: 'POST', body })
}
