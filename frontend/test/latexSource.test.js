import test from 'node:test'
import assert from 'node:assert/strict'
import { bullets, applyEdits, replacement } from '../src/pages/latexSource.js'

const original = '\\resumeItem{Built \\textbf{Node.js} services and reduced delays by 40\\%.}'
const source = ['\\begin{document}',original,original,'\\end{document}'].join('\r\n')
test('only the chosen occurrence changes, preserving commands and line endings', () => {
  const parts = bullets(source)
  assert.equal(parts.length, 2)
  const value = parts[1].text.replace('Built', 'Designed & built')
  assert.equal(applyEdits(source, [{ part: parts[1], value }]), source.replaceAll(original + '\r\n\\end', original.replace('Built', 'Designed \\& built') + '\r\n\\end'))
  assert.equal(replacement(parts[1], 'Dropped formatting'), null)
  assert.equal(applyEdits(source, []), source)
})
test('skips unsupported macros and comments and escapes inserted commands', () => {
  assert.equal(bullets('% ' + original + '\n\\item See \\href{https://example.org}{my full project details here}').length, 0)
  assert.match(replacement(bullets(source)[0], '[[0]]text[[1]] \\input{file}'), /textbackslash/)
})

test('exposes summary and skills in source order, protecting labels and layout', () => {
  const text = '\\resumeSummary{Experienced developer building production services.}\n\\resumeSkill{Languages}{SQL, Java}\n\\textbf{Tools}{: Docker, Git}'
  const parts = bullets(text)
  assert.deepEqual(parts.map(p => p.label), ['Summary', 'Languages', 'Tools'])
  assert.equal(applyEdits(text, [{ part: parts[1], value: 'Java, SQL' }]), text.replace('SQL, Java', 'Java, SQL'))
})
