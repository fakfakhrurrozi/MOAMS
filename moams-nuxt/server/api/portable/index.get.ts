import { requireUser } from '../../utils/auth'
import { presentPortables } from '../../utils/portable'
import { readData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  return presentPortables(await readData())
})
