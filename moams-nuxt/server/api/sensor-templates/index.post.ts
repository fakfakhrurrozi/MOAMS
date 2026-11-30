import { readBody } from 'h3'
import { requireSuperadmin } from '../../utils/auth'
import { presentSensorTemplate, validateSensorTemplatePayload } from '../../utils/sensor-templates'
import { readData, writeData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const body = await readBody(event)
  const data = await readData()
  const template = { id: crypto.randomUUID(), ...validateSensorTemplatePayload(data, body), createdAt: new Date().toISOString() }
  data.sensorTemplates = [...(data.sensorTemplates || []), template]
  await writeData(data)
  return presentSensorTemplate(template, data)
})
