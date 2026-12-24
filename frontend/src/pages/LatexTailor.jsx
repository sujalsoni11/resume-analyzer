import React, { useRef, useState } from 'react'
import api from '../services/api'
import { bullets, passage, replacement, applyEdits } from './latexSource.js'

const field = 'block w-full p-3 my-2 rounded-xl border bg-white text-dark-teal'
const button = 'px-4 py-2 rounded-xl bg-dark-teal text-cream dark:bg-lime-300 dark:text-dark-teal disabled:opacity-50'

export default function LatexTailor({ back }) {
  const [source, setSource] = useState('')
  const [name, setName] = useState('')
  const [parts, setParts] = useState([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const area = useRef(null)
  const accepted = parts.filter(p => p.accepted)
  const update = (part, patch) => setParts(old => old.map(p => p === part ? { ...p, ...patch } : p))

  async function load(file) {
    if (!file) return
    setMessage('')
    if (!/\.tex$/i.test(file.name) || file.size > 500000) return setMessage('Choose a UTF-8 .tex file under 500 KB.')
    setBusy(true)
    try {
      const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer())
      setName(file.name)
      setSource(text)
      setParts(bullets(text).map(p => ({ ...p, selected: true })))
    } catch { setMessage('Could not read UTF-8 source.') }
    finally { setBusy(false) }
  }

  function addSelection() {
    const { selectionStart, selectionEnd } = area.current
    // Textarea positions use LF even when the uploaded file uses CRLF.
    const offset = index => source.match(/\r\n|[\s\S]/g)?.slice(0, index).join('').length || 0
    const part = passage(source, offset(selectionStart), offset(selectionEnd))
    if (!part || part.text.length < 30) return setMessage('Select 30–1,200 characters of prose inside the LaTeX commands.')
    if (parts.some(p => p.start < part.end && part.start < p.end)) return setMessage('This overlaps an existing passage.')
    setParts([...parts, { ...part, selected: true }].sort((a, b) => a.start - b.start))
    setMessage('')
  }

  async function generate(event) {
    event.preventDefault()
    const inputs = Object.fromEntries(new FormData(event.currentTarget))
    const chosen = parts.filter(p => p.selected && !p.skills)
    if (accepted.length && !window.confirm('Replace current suggestions and edits?')) return
    setBusy(true)
    setMessage('')
    try {
      const { data } = !chosen.length ? { data: { suggestions: [] } } : await api.post('/tailor/latex', { ...inputs, lines: chosen.map(p => p.text) }, { timeout: 120000 })
      let count = 0
      setParts(parts.map(p => {
        if (p.skills && p.selected) {
          const jd = (inputs.jobRole + ' ' + inputs.jobDescription).toLowerCase()
          const rank = skill => Number(jd.includes(skill.toLowerCase()))
          const value = p.text.split(', ').sort((a, b) => rank(b) - rank(a)).join(', ')
          if (value !== p.text) count++
          return { ...p, value, accepted: false, reason: value === p.text ? '' : 'Existing skills mentioned in the posting come first.' }
        }
        const suggestion = data.suggestions.find(s => s.line === chosen.indexOf(p))
        const valid = suggestion && replacement(p, suggestion.replacement) !== null
        if (valid) count++
        return { ...p, accepted: false, value: valid ? suggestion.replacement : p.text, reason: valid ? suggestion.reason : '' }
      }))
      setMessage(count + ' suggestions. Review and tick the changes to include.')
    } catch (e) { setMessage(e.response?.data?.message || 'Generation failed. Check your backend and retry.') }
    finally { setBusy(false) }
  }

  function download() {
    try {
      const result = applyEdits(source, accepted.map(part => ({ part, value: part.value ?? part.text })))
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([result], { type: 'text/plain;charset=utf-8' }))
      link.download = name.replace(/\.tex$/i, '-tailored.tex')
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60000)
      setMessage('Compile the downloaded source in a copy of your original project with the same compiler.')
    } catch (e) { setMessage(e.message) }
  }

  return <main className="max-w-4xl mx-auto space-y-4 text-dark-teal dark:text-cream">
    <button disabled={busy} onClick={() => { if (!accepted.length || window.confirm('Leave without keeping local changes?')) back() }}>← PDF mode</button>
    <h1 className="text-3xl font-bold">Tailor LaTeX source</h1>
    <p>Only selected passages and job details go to the AI. Changes stay in this tab until downloaded. Use your original project to compile the edited file.</p>
    <fieldset disabled={busy || !!source}>
      <input aria-label="LaTeX file" type="file" accept=".tex" onChange={e => load(e.target.files[0])} />
    </fieldset>
    {source && <fieldset disabled={busy} className="space-y-4 min-w-0">
      <details open={!parts.length}>
        <summary>Source · highlight any extra passage to edit</summary>
        <textarea ref={area} readOnly rows={12} className={field + ' font-mono text-xs'} value={source} />
        <button className={button} onClick={addSelection}>Add highlighted passage</button>
      </details>
      <form onSubmit={generate}>
        <label>Job role<input className={field} name="jobRole" minLength={2} maxLength={120} required /></label>
        <label>Job description<textarea className={field} rows={5} name="jobDescription" required minLength={40} maxLength={15000} /></label>
        <button className={button} disabled={!parts.some(p => p.selected)}>Tailor selected passages</button>
      </form>
      <p>Keep numbered formatting markers such as [[0]] and [[1]] around the formatted words. Type plain text, including % and &amp;. Special characters are escaped automatically.</p>
      {parts.map(p => <section key={p.start} className="border rounded-xl p-4 space-y-2 break-words">
        <label><input type="checkbox" checked={p.selected} onChange={e => update(p, { selected: e.target.checked })} /> {p.label || "Selection"} · {p.skills ? "Prioritize locally" : "Send for tailoring"}</label>
        <p>{p.text}</p>
        {p.reason && <p className="italic">{p.reason}</p>}
        <textarea aria-label="Revised wording" className={field} rows={3} value={p.value ?? p.text} onChange={e => update(p, { value: e.target.value, accepted: true })} />
        <label><input type="checkbox" checked={!!p.accepted} onChange={e => update(p, { accepted: e.target.checked })} /> Include this edit</label>
      </section>)}
      <button disabled={!accepted.length} className={button} onClick={download}>Download edited .tex ({accepted.length})</button>
    </fieldset>}
    <p role="status" className="sticky bottom-0 bg-white text-dark-teal rounded-lg px-3">{busy ? 'Working…' : message}</p>
  </main>
}
