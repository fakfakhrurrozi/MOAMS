import type { RunInsiden } from './insiden-store'

/** Run yang masih RUNNING lebih dari 15 menit berarti prosesnya terputus (mis. server dimulai ulang). */
const BATAS_RUN_MS = 15 * 60_000

export function runEfektif(run: RunInsiden): RunInsiden {
  if (run.status === 'RUNNING' && Date.now() - Date.parse(run.dimulai) > BATAS_RUN_MS) {
    return { ...run, status: 'FAILED' }
  }
  return run
}
