import { access, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'

function wrapText(font: PDFFont, text: string, size: number, maxWidth: number) {
  const words = String(text || '-').split(/\s+/).filter(Boolean)
  if (!words.length) return ['-']
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (font.widthOfTextAtSize(next, size) <= maxWidth) line = next
    else {
      if (line) lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  return lines
}

function safeFileToken(value: string) {
  return value.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'MOAMS'
}

export async function buildMonthlyReportPdf(report: any) {
  const pdf = await PDFDocument.create()
  const pageSize: [number, number] = [841.89, 595.28]
  const margin = 40
  const headerColor = rgb(0, 0.356, 0.675)
  const textColor = rgb(0.078, 0.125, 0.2)
  const mutedColor = rgb(0.392, 0.455, 0.545)
  const lineColor = rgb(0.84, 0.87, 0.91)
  const fillColor = rgb(0.965, 0.976, 0.992)

  const fontRegular = await pdf.embedFont(StandardFonts.Helvetica)
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold)
  let logo: any
  const logoPath = resolve(process.cwd(), 'public/img/logo-bmkg.png')
  await access(logoPath).then(async () => {
    logo = await pdf.embedPng(await readFile(logoPath))
  }).catch(() => undefined)

  let page = pdf.addPage(pageSize)
  let y = page.getHeight() - margin

  function newPage() {
    page = pdf.addPage(pageSize)
    y = page.getHeight() - margin
  }

  function ensureSpace(height: number) {
    if (y - height < margin) newPage()
  }

  function drawLine() {
    page.drawLine({
      start: { x: margin, y },
      end: { x: page.getWidth() - margin, y },
      thickness: 1,
      color: lineColor
    })
    y -= 14
  }

  function drawTextLine(text: string, options?: { bold?: boolean, size?: number, color?: any, indent?: number }) {
    const size = options?.size || 10
    ensureSpace(size + 6)
    page.drawText(text, {
      x: margin + (options?.indent || 0),
      y,
      size,
      font: options?.bold ? fontBold : fontRegular,
      color: options?.color || textColor
    })
    y -= size + 5
  }

  function drawParagraph(text: string, options?: { size?: number, indent?: number, color?: any }) {
    const size = options?.size || 10
    const width = page.getWidth() - (margin * 2) - (options?.indent || 0)
    const lines = wrapText(fontRegular, text, size, width)
    ensureSpace(lines.length * (size + 4) + 4)
    for (const line of lines) {
      page.drawText(line, {
        x: margin + (options?.indent || 0),
        y,
        size,
        font: fontRegular,
        color: options?.color || textColor
      })
      y -= size + 4
    }
    y -= 2
  }

  function drawSectionTitle(title: string) {
    ensureSpace(24)
    page.drawText(title, {
      x: margin,
      y,
      size: 13,
      font: fontBold,
      color: headerColor
    })
    y -= 16
    drawLine()
  }

  function drawSummaryCards(items: Array<{ label: string, value: string }>) {
    const cardWidth = (page.getWidth() - (margin * 2) - 18) / 3
    const cardHeight = 54
    let index = 0
    while (index < items.length) {
      ensureSpace(cardHeight + 10)
      const rowItems = items.slice(index, index + 3)
      rowItems.forEach((item, column) => {
        const x = margin + column * (cardWidth + 9)
        page.drawRectangle({
          x,
          y: y - cardHeight,
          width: cardWidth,
          height: cardHeight,
          color: fillColor,
          borderColor: lineColor,
          borderWidth: 1
        })
        page.drawText(item.label, {
          x: x + 10,
          y: y - 18,
          size: 9,
          font: fontRegular,
          color: mutedColor
        })
        page.drawText(item.value, {
          x: x + 10,
          y: y - 38,
          size: 18,
          font: fontBold,
          color: textColor
        })
      })
      y -= cardHeight + 12
      index += 3
    }
  }

  function drawTable(
    title: string,
    columns: Array<{ key: string, label: string, width: number }>,
    rows: Record<string, any>[]
  ) {
    drawSectionTitle(title)
    if (!rows.length) {
      drawParagraph('Tidak ada data pada periode ini.', { color: mutedColor })
      return
    }

    const headerHeight = 18
    const rowFontSize = 8.5

    function drawHeader() {
      ensureSpace(headerHeight + 8)
      let cursorX = margin
      page.drawRectangle({
        x: margin,
        y: y - headerHeight,
        width: page.getWidth() - margin * 2,
        height: headerHeight,
        color: rgb(0.93, 0.96, 0.99),
        borderColor: lineColor,
        borderWidth: 1
      })
      for (const column of columns) {
        page.drawText(column.label, {
          x: cursorX + 4,
          y: y - 12,
          size: 8,
          font: fontBold,
          color: textColor
        })
        cursorX += column.width
      }
      y -= headerHeight
    }

    drawHeader()
    for (const row of rows) {
      const cells = columns.map((column) => wrapText(fontRegular, String(row[column.key] ?? '-'), rowFontSize, column.width - 8))
      const rowHeight = Math.max(...cells.map((cell) => cell.length), 1) * (rowFontSize + 3) + 8
      if (y - rowHeight < margin) {
        newPage()
        drawHeader()
      }
      page.drawRectangle({
        x: margin,
        y: y - rowHeight,
        width: page.getWidth() - margin * 2,
        height: rowHeight,
        borderColor: lineColor,
        borderWidth: 1
      })
      let cursorX = margin
      columns.forEach((column, index) => {
        let cellY = y - 11
        for (const line of cells[index] ?? []) {
          page.drawText(line, {
            x: cursorX + 4,
            y: cellY,
            size: rowFontSize,
            font: fontRegular,
            color: textColor
          })
          cellY -= rowFontSize + 3
        }
        cursorX += column.width
      })
      y -= rowHeight
    }
    y -= 10
  }

  if (logo) {
    page.drawImage(logo, {
      x: margin,
      y: y - 42,
      width: 42,
      height: 42
    })
  }
  page.drawText('MOAMS Monthly Report', {
    x: margin + 54,
    y: y - 6,
    size: 20,
    font: fontBold,
    color: headerColor
  })
  page.drawText('Maritime Observation Asset Management System', {
    x: margin + 54,
    y: y - 24,
    size: 10,
    font: fontRegular,
    color: mutedColor
  })
  page.drawText(`Periode: ${report.filters.periodLabel}`, {
    x: page.getWidth() - 230,
    y: y - 10,
    size: 11,
    font: fontBold,
    color: textColor
  })
  page.drawText(`Aset: ${report.assetStatuses.length === 1 ? report.assetStatuses[0].code : 'Semua Aloptama'}`, {
    x: page.getWidth() - 230,
    y: y - 26,
    size: 10,
    font: fontRegular,
    color: mutedColor
  })
  y -= 56
  drawLine()

  drawSummaryCards([
    { label: 'Total Aset', value: String(report.summary.assetsTotal) },
    { label: 'Aktif', value: String(report.summary.activeTotal) },
    { label: 'Tidak Aktif', value: String(report.summary.inactiveTotal) },
    { label: 'Maintenance Bulanan', value: String(report.summary.maintenanceTotal) },
    { label: 'Kalibrasi Bulanan', value: String(report.summary.calibrationTotal) },
    { label: 'Alert Monitoring', value: String(report.summary.monitoringAlertTotal) }
  ])

  drawSectionTitle('Ringkasan Aktivitas')
  report.activitySummary.forEach((item: string) => drawParagraph(`- ${item}`))

  drawTable(
    'Status Alat',
    [
      { key: 'code', label: 'Kode', width: 70 },
      { key: 'name', label: 'Nama Aloptama', width: 180 },
      { key: 'categoryLabel', label: 'Kategori', width: 90 },
      { key: 'statusLabel', label: 'Status Aset', width: 90 },
      { key: 'monitoringStatus', label: 'Status API', width: 90 },
      { key: 'availabilityText', label: 'SLA', width: 48 },
      { key: 'followUp', label: 'Tindak Lanjut', width: 154 }
    ],
    report.assetStatuses.map((item: any) => ({
      ...item,
      availabilityText: item.availabilityPercent == null ? '-' : `${Number(item.availabilityPercent).toFixed(1)}%`
    }))
  )

  drawTable(
    'Riwayat Maintenance',
    [
      { key: 'maintenanceDate', label: 'Tanggal', width: 70 },
      { key: 'assetCode', label: 'Kode', width: 60 },
      { key: 'maintenanceTypeLabel', label: 'Jenis', width: 90 },
      { key: 'technicianLabel', label: 'Teknisi', width: 110 },
      { key: 'description', label: 'Deskripsi', width: 240 },
      { key: 'attachmentText', label: 'Lampiran', width: 72 }
    ],
    report.maintenanceHistory.map((item: any) => ({
      ...item,
      attachmentText: `${item.photos?.length || 0} foto / ${item.documents?.length || 0} dok`
    }))
  )

  drawTable(
    'Riwayat Kalibrasi',
    [
      { key: 'calibrationDate', label: 'Tanggal', width: 70 },
      { key: 'assetCode', label: 'Kode', width: 60 },
      { key: 'vendorLabel', label: 'Vendor', width: 110 },
      { key: 'certificateNumber', label: 'Sertifikat', width: 120 },
      { key: 'statusLabel', label: 'Status', width: 90 },
      { key: 'daysLeftText', label: 'Sisa Hari', width: 62 },
      { key: 'documentText', label: 'Dokumen', width: 88 }
    ],
    report.calibrationHistory.map((item: any) => ({
      ...item,
      daysLeftText: String(item.daysLeft),
      documentText: `${item.documents?.length || 0} berkas`
    }))
  )

  const pageCount = pdf.getPageCount()
  for (let index = 0; index < pageCount; index += 1) {
    const footerPage = pdf.getPage(index)
    footerPage.drawLine({
      start: { x: margin, y: 24 },
      end: { x: footerPage.getWidth() - margin, y: 24 },
      thickness: 1,
      color: lineColor
    })
    footerPage.drawText(`MOAMS - ${report.filters.periodLabel}`, {
      x: margin,
      y: 10,
      size: 8,
      font: fontRegular,
      color: mutedColor
    })
    footerPage.drawText(`Halaman ${index + 1} dari ${pageCount}`, {
      x: footerPage.getWidth() - margin - 70,
      y: 10,
      size: 8,
      font: fontRegular,
      color: mutedColor
    })
  }

  const assetToken = report.assetStatuses.length === 1
    ? safeFileToken(report.assetStatuses[0].code || report.assetStatuses[0].name)
    : 'Semua_Aloptama'
  const fileName = `Report_${assetToken}_${safeFileToken(report.filters.monthLabel)}_${report.filters.year}.pdf`
  return { bytes: await pdf.save(), fileName }
}
