// Daftar ekstensi berkas yang diterima seluruh form unggahan MOAMS.
// Mencakup format Google Workspace (.gdoc/.gsheet/.gslides) dan format
// ekspor/OpenDocument yang umum dipakai saat mengunduh dari Google Drive.
export const documentFileAccept = [
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
  '.csv', '.txt', '.rtf', '.zip',
  '.odt', '.ods', '.odp',
  '.gdoc', '.gsheet', '.gslides',
  '.jpg', '.jpeg', '.png'
].join(',')

export const photoFileAccept = ['.jpg', '.jpeg', '.png', '.webp', '.heic'].join(',')

const allowedLinkHosts = [
  'docs.google.com',
  'drive.google.com',
  'sheets.google.com',
  'slides.google.com',
  'forms.google.com'
]

export interface NormalizedAttachmentLink {
  url: string
  provider: string
  suggestedTitle: string
}

/**
 * Memvalidasi tautan lampiran. Hanya menerima http(s), dan menandai
 * tautan Google Workspace agar bisa ditampilkan berbeda di galeri.
 */
export function normalizeAttachmentLink(rawUrl: string, rawTitle?: string): NormalizedAttachmentLink {
  const trimmed = String(rawUrl || '').trim()
  if (!trimmed) throw new Error('Tautan dokumen kosong')

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error('Tautan dokumen tidak valid. Gunakan URL lengkap diawali https://')
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Tautan dokumen harus memakai http:// atau https://')
  }

  const host = parsed.hostname.toLowerCase()
  const isGoogle = allowedLinkHosts.includes(host) || host.endsWith('.google.com')
  const provider = isGoogle ? 'GOOGLE' : 'EXTERNAL'

  const title = String(rawTitle || '').trim()
    || (isGoogle ? 'Dokumen Google' : parsed.hostname)

  return { url: parsed.toString(), provider, suggestedTitle: title }
}

export function isGoogleDocsUrl(url?: string) {
  if (!url) return false
  try {
    const host = new URL(url).hostname.toLowerCase()
    return allowedLinkHosts.includes(host) || host.endsWith('.google.com')
  } catch {
    return false
  }
}
