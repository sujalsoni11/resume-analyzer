import { PDFDocument, PageSizes, StandardFonts, rgb } from 'pdf-lib'
import { sectionHeading } from './resumeLayout.js'

function wrap(text, font, size, width) {
  const fits = value => font.widthOfTextAtSize(value, size) <= width
  const rows = []
  let row = ''
  for (const word of text.split(/\s+/)) {
    if (row && fits(row + ' ' + word)) {
      row += ' ' + word
      continue
    }
    if (row) rows.push(row)
    row = ''
    for (const char of word) {
      if (!fits(row + char)) {
        rows.push(row)
        row = ''
      }
      row += char
    }
  }
  return [...rows, row]
}

export async function renderResume(text) {
  const pdf = await PDFDocument.create()
  pdf.setTitle('Resume')
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const [width, height] = PageSizes.A4
  const margin = 40
  const accent = rgb(0.05, 0.26, 0.26)
  let page, y
  function nextPage() {
    page = pdf.addPage(PageSizes.A4)
    y = height - margin
  }
  nextPage()
  const lines = text.trim().split(/\r?\n/)
  for (const [i, value] of lines.entries()) {
    const line = value.trim()
    if (!line) { y -= 6; continue }
    const heading = sectionHeading.test(line)
    const font = !i || heading ? bold : regular
    const size = !i ? 18 : heading ? 11 : 10.5
    const leading = size + 3
    const rows = wrap(line, font, size, width - margin * 2)
    const needed = rows.length * leading + (heading ? 30 : 0)
    if (needed <= height - margin * 2 && y - needed < margin) nextPage()
    if (heading && y < height - margin) y -= 6
    for (const row of rows) {
      if (y - leading < margin) nextPage()
      page.drawText(row, { x: margin, y: y - size, font, size, color: font === bold ? accent : rgb(0.1, 0.1, 0.1) })
      y -= leading
    }
    if (heading) page.drawLine({ start: { x: margin, y }, end: { x: width - margin, y }, thickness: 0.6, color: accent })
    y -= heading || !i ? 5 : 2
  }
  return pdf.save()
}

export async function downloadResume(text, company, role) {
  const bytes = await renderResume(text)
  const link = document.createElement('a')
  const filename = ['Resume', company, role].filter(Boolean).join('_')
  link.download = filename.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 120) + '.pdf'
  link.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}
