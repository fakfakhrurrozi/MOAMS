/**
 * Mengirim FormData (foto/dokumen) sambil melaporkan kemajuan unggah, karena $fetch
 * tidak menyediakan progres. Galat dilempar dengan bentuk yang sama dengan $fetch
 * (`error.data.statusMessage`), sehingga penangan galat halaman tidak perlu diubah.
 *
 * onProgres(persen): 0–100 selama berkas terkirim; null bila ukuran tidak diketahui.
 */
export function kirimDenganProgres<T = any>(url: string, opsi: { method: string, body: FormData }, onProgres?: (persen: number | null) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open(opsi.method, url)
    xhr.withCredentials = true
    xhr.setRequestHeader('accept', 'application/json')
    xhr.upload.onprogress = (e) => onProgres?.(e.lengthComputable ? Math.round(e.loaded / e.total * 100) : null)
    xhr.upload.onload = () => onProgres?.(100)
    xhr.onload = () => {
      let data: any = null
      try { data = xhr.responseText ? JSON.parse(xhr.responseText) : null } catch { data = xhr.responseText }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as T)
      else reject(Object.assign(new Error(data?.statusMessage || `HTTP ${xhr.status}`), { statusCode: xhr.status, data }))
    }
    xhr.onerror = () => reject(Object.assign(new Error('Koneksi ke server terputus'), { statusCode: 0, data: { statusMessage: 'Koneksi ke server terputus saat mengunggah.' } }))
    xhr.send(opsi.body)
  })
}
