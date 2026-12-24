// Work in original source offsets. Never regenerate the document or preamble.
const special = /[\\{}$%&#_^~]/g
const encode = text => text.replace(special, ch =>
  ({ '\\': '\\textbackslash{}', '^': '\\textasciicircum{}', '~': '\\textasciitilde{}' })[ch] || '\\' + ch)

export function passage(source, start, end) {
  const raw = source.slice(start, end)
  const tokens = []
  if (!raw.trim() || /\[\[\d+\]\]/.test(raw)) return null
  const text = raw.replace(/\\(?:textbf|emph|textit|underline|texttt)\{|\\[%&#_$]|}|[\\{~$%&#_^]/g, part => {
    if (part.length === 2 && part.startsWith('\\')) return part[1]
    if (part === '}' || part.endsWith('{') && part.length > 1)
      return '[[' + (tokens.push(part) - 1) + ']]'
    return '\0'
  }).replace(/\s+/g, ' ').trim()
  if (text.includes('\0') || !text || text.length > 1200) return null
  let depth = 0
  for (const token of tokens) {
    depth += token === '}' ? -1 : 1
    if (depth < 0) return null
  }
  return depth ? null : { start, end, text, tokens }
}

export function bullets(source) {
  const found = []
  const begin = source.indexOf('\\begin{document}')
  const pattern = /^[ \t]*\\(resumeItem|item|cvItem|resumeSummary)\b[ \t]*(?:\r?\n[ \t]*)?/gm
  for (const match of source.matchAll(pattern)) {
    if (match.index < begin) continue
    if (source.lastIndexOf('\\end{document}', match.index) !== -1) break
    let start = match.index + match[0].length
    let end = start
    if (source[start] === '{') {
      end = ++start
      let depth = 1
      while (end < source.length) {
        if (source[end] === '\\') { end += 2; continue }
        if (source[end] === '{') depth++
        if (source[end] === '}' && --depth === 0) break
        end++
      }
      if (depth) continue
    } else if (match[1] === 'item') {
      while (end < source.length && !/[\r\n]/.test(source[end])) end++
    } else continue
    const part = passage(source, start, end)
    if (part && part.text.length >= 30 && !/@|https?:|www\./i.test(part.text)) found.push({ ...part, label: match[1] === 'resumeSummary' ? 'Summary' : 'Bullet' })
  }
  // Keep category labels and typesetting outside the editable skill list.
  const skills = /^[ \t]*\\(?:resumeSkill\{([^{}\r\n]+)\}\{|textbf\{([^{}\r\n]+)\}\{:[ \t]*)([^{}\r\n]+)\}/gm
  for (const match of source.matchAll(skills)) {
    if (match.index < begin || source.lastIndexOf('\\end{document}', match.index) !== -1) continue
    const end = match.index + match[0].length - 1
    const part = passage(source, end - match[3].length, end)
    if (part) found.push({ ...part, label: match[1] || match[2], skills: true })
  }
  return found.sort((a, b) => a.start - b.start)
}

export function replacement(part, value) {
  const pieces = value.split(/(\[\[\d+\]\])/)
  if (!value.trim() || pieces.length !== 2 * part.tokens.length + 1) return null
  let result = ''
  for (const [i, piece] of pieces.entries()) {
    if (i % 2 === 0) result += encode(piece)
    else {
      const n = (i - 1) / 2
      if (piece !== '[[' + n + ']]') return null
      result += part.tokens[n]
    }
  }
  return result
}

export function applyEdits(source, edits) {
  let boundary = source.length
  for (const { part, value } of [...edits].sort((a, b) => b.part.start - a.part.start)) {
    const updated = replacement(part, value)
    if (updated === null || part.end > boundary) throw Error('Check formatting markers and overlapping selections.')
    source = source.slice(0, part.start) + updated + source.slice(part.end)
    boundary = part.start
  }
  return source
}
