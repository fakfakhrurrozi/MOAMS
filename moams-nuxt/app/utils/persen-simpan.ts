/**
 * Persentase bilah simpan formulir berlampiran: unggah berkas 0–90%, lalu 95% selama server
 * menyimpan (memproses foto, mengirim ke Drive), dan selesai saat respons diterima.
 */
export function persenSimpan(unggah: number | null | undefined) {
  if (unggah == null) return 2
  return unggah < 100 ? Math.max(2, Math.round(unggah * 0.9)) : 95
}
