// Driver Chrome DevTools Protocol minimal (Node 24: WebSocket bawaan) untuk uji E2E modul Satelit.
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const CHROME = process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const tunggu = ms => new Promise(r => setTimeout(r, ms))

export async function bukaChrome(port = 9333) {
  const profil = mkdtempSync(path.join(tmpdir(), 'cdp-'))
  const proses = spawn(CHROME, [`--remote-debugging-port=${port}`, '--headless=new', '--disable-gpu', `--user-data-dir=${profil}`,
    '--window-size=1440,1000', '--no-first-run', ...(process.env.CHROME_EXTRA ? process.env.CHROME_EXTRA.split(' ') : []), 'about:blank'], { stdio: 'ignore' })
  let target
  for (let i = 0; i < 50; i++) {
    try {
      const daftar = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
      target = daftar.find(t => t.type === 'page')
      if (target) break
    } catch {}
    await tunggu(200)
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise(r => ws.addEventListener('open', r, { once: true }))
  let id = 0
  const tunda = new Map()
  const pendengar = []
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data)
    if (m.id && tunda.has(m.id)) {
      const { ok, gagal } = tunda.get(m.id)
      tunda.delete(m.id)
      m.error ? gagal(new Error(m.error.message)) : ok(m.result)
    } else if (m.method) pendengar.forEach(f => f(m))
  })
  const kirim = (method, params = {}) => new Promise((ok, gagal) => {
    const n = ++id
    tunda.set(n, { ok, gagal })
    ws.send(JSON.stringify({ id: n, method, params }))
  })
  await kirim('Page.enable')
  await kirim('Network.enable')
  await kirim('Runtime.enable')
  const permintaan = []
  const peristiwa = []
  const konsol = []
  pendengar.push(m => peristiwa.push(m))
  pendengar.push(m => {
    if (m.method === 'Network.requestWillBeSent') permintaan.push(m.params.request.url)
    if (m.method === 'Runtime.exceptionThrown') konsol.push('EXC ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text))
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) {
      konsol.push(`${m.params.type} ` + m.params.args.map(a => a.value ?? a.description ?? '').join(' '))
    }
  })
  return {
    kirim, permintaan, konsol, peristiwa,
    async buka(url, jeda = 4000) {
      const muat = new Promise(r => pendengar.push(m => { if (m.method === 'Page.loadEventFired') r() }))
      await kirim('Page.navigate', { url })
      await Promise.race([muat, tunggu(20000)])
      await tunggu(jeda)
    },
    async nilai(expr) {
      const r = await kirim('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'evaluate gagal')
      return r.result.value
    },
    async gerakKursor(x, y) {
      await kirim('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
      await tunggu(250)
    },
    async klik(x, y) {
      await kirim('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
      await kirim('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
      await tunggu(300)
    },
    async tombol(key, code, keyCode) {
      await kirim('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode })
      await kirim('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode })
      await tunggu(800)
    },
    async ukuran(lebar, tinggi) {
      await kirim('Emulation.setDeviceMetricsOverride', { width: lebar, height: tinggi, deviceScaleFactor: 1, mobile: lebar < 800 })
      await tunggu(600)
    },
    async foto(berkas, penuh = true) {
      const r = await kirim('Page.captureScreenshot', { format: 'png', captureBeyondViewport: penuh })
      writeFileSync(berkas, Buffer.from(r.data, 'base64'))
    },
    async cookie(nama, isi, domain = '127.0.0.1') {
      await kirim('Network.setCookie', { name: nama, value: isi, domain, path: '/' })
    },
    tutup() { ws.close(); proses.kill() }
  }
}
