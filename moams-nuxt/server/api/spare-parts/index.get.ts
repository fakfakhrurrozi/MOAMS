import { requireUser } from '../../utils/auth'
import { presentSpareParts } from '../../utils/spare-part-presenter'
import { readData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  return presentSpareParts(await readData())
})
