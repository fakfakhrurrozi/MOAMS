import { requireUser } from '../../utils/auth'
import { presentSensorTemplate } from '../../utils/sensor-templates'
import { readData } from '../../utils/store'

/** Katalog Sensor; pengguna biasa hanya menerima yang aktif (untuk dropdown Detail Alat). */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const data = await readData()
  const semua = getQuery(event).includeInactive === '1' && user.role === 'SUPERADMIN'
  return (data.sensorTemplates || [])
    .filter(item => semua || item.active)
    .map(item => presentSensorTemplate(item, data))
    .sort((a, b) => `${a.manufacturer} ${a.model} ${a.name}`.localeCompare(`${b.manufacturer} ${b.model} ${b.name}`, 'id'))
})
