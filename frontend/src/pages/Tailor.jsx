import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { resumeAPI, tailorAPI } from '../services/api'
import { sectionHeading } from './resumeLayout.js'
import LatexTailor from './LatexTailor.jsx'
import './tailor.css'

const field = 'block w-full rounded-xl border border-gray-300 bg-white text-dark-teal p-3 my-2'
const action = 'rounded-xl px-4 py-2 bg-dark-teal text-cream dark:bg-lime-300 dark:text-dark-teal font-semibold disabled:opacity-50'
const panel = 'border border-current/20 rounded-2xl p-5 space-y-4'

function Paper({ text }) {
  return <article className="resume-paper">
    {text.split('\n').map((line, i) => {
      if (!i) return <h1 key={i}>{line}</h1>
      if (sectionHeading.test(line.trim()))
        return <h2 key={i}>{line}</h2>
      return <p key={i}>{line || '\u00a0'}</p>
    })}
  </article>
}

function Review({ version, draft, setDraft }) {
  useEffect(() => {
    document.body.classList.add('printing-resume')
    return () => document.body.classList.remove('printing-resume')
  }, [])
  const original = version.lines.join('\n')
  const matches = text => version.keywords.filter(k => text.toLowerCase().includes(k))
  const current = matches(draft)
  const rows = draft.split('\n')
  function replace(index, value) {
    const next = [...rows]
    next[index] = value
    setDraft(next.join('\n'))
  }
  return <>
    <section className={panel}>
      <h2 className="text-xl font-bold">{version.jobRole} · {version.company || 'Personal draft'}</h2>
      <details><summary>Job description</summary><p className="whitespace-pre-wrap">{version.jobDescription}</p></details>
      {!!version.keywords.length && <>
        <p>Keyword text matches · Original {matches(original).length}/{version.keywords.length} · Draft {current.length}/{version.keywords.length}</p>
        <p>Missing phrases · {version.keywords.filter(k => !current.includes(k)).join(', ') || 'None'}</p>
        <small>This counts text matches only. Include skills you can demonstrate.</small>
      </>}
      <h3 className="font-bold">Review proposed edits</h3>
      <p>Check every claim. Only changes you accept appear in the draft. Review suggestions before editing line breaks.</p>
      {!version.suggestions.length && <p>No suitable rewrites passed validation. You can still edit below.</p>}
      {version.suggestions.map(({ line, replacement, reason }) => {
        const before = version.lines[line]
        const accepted = rows[line] === replacement
        const changed = !accepted && rows[line] !== before
        return <div key={line} className="border-t pt-4 space-y-2">
          <p><strong>Original · </strong>{before}</p>
          <p><strong>Suggested · </strong>{replacement}</p>
          <p className="text-sm italic">{reason}</p>
          {changed ? <small>Line edited or moved. Apply manually below.</small> :
            <button className={action} onClick={() => replace(line, accepted ? before : replacement)}>
              {accepted ? 'Undo change' : 'Accept change'}
            </button>}
        </div>
      })}
    </section>
    <div className="grid xl:grid-cols-2 gap-4">
      <label className="font-bold">Edit draft
        <textarea className={field + ' font-normal text-sm'} rows={32} maxLength={40000}
          value={draft} onChange={e => setDraft(e.target.value)} />
      </label>
      <div className="min-w-0"><strong>Resume preview</strong><Paper text={draft} /></div>
    </div>
    {createPortal(<div id="tailor-print"><Paper text={draft} /></div>, document.body)}
  </>
}

export default function Tailor() {
  const [latex, setLatex] = useState(false)
  const [sources, setSources] = useState([])
  const [versions, setVersions] = useState([])
  const [resumeId, setResumeId] = useState('')
  const [file, setFile] = useState(null)
  const [version, setVersion] = useState(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const dirty = version && version.draft !== draft
  useEffect(() => {
    if (!dirty) return
    const warn = e => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  async function run(label, task) {
    setError('')
    setBusy(label)
    try { await task() }
    catch (e) { setError(e.response?.data?.message || 'Request failed. Please retry.') }
    finally { setBusy('') }
  }

  useEffect(() => {
    run('Loading resumes…', async () => {
      const [list, history] = await Promise.all([resumeAPI.getAll({ limit: 50 }), tailorAPI.list()])
      setSources(list.data.resumes)
      setVersions(history.data)
    })
  }, [])

  function show(data) {
    setVersion(data)
    setDraft(data.draft)
    setVersions(old => [data, ...old.filter(v => v._id !== data._id)])
    window.scrollTo(0, 0)
  }

  async function saveEdits() {
    if (!dirty) return
    const { data } = await tailorAPI.save(version._id, draft, version.__v)
    setVersion({ ...version, ...data })
    setVersions(old => [data, ...old.filter(v => v._id !== data._id)])
  }

  function finalize() {
    run('Saving and preparing PDF…', async () => {
      await saveEdits()
      try {
        const { downloadResume } = await import('./resumePdf.js')
        await downloadResume(draft, version.company, version.jobRole)
      } catch {
        setError('Your draft is saved. PDF creation failed, possibly due to unsupported characters. Use Print and choose Save as PDF.')
      }
    })
  }

  function generate(e) {
    e.preventDefault()
    const values = Object.fromEntries(new FormData(e.currentTarget))
    run('Preparing tailored draft…', async () => {
      let id = resumeId
      if (file) {
        const form = new FormData()
        form.append('resume', file)
        const { data } = await resumeAPI.upload(form)
        id = data.resume.id || data.resume._id
        setSources(old => [{ ...data.resume, _id: id }, ...old])
        setResumeId(id)
        setFile(null)
      }
      show((await tailorAPI.create({ ...values, resumeId: id })).data)
    })
  }

  if (latex) return <LatexTailor back={() => setLatex(false)} />

  return <main className="max-w-6xl mx-auto space-y-5 text-dark-teal dark:text-cream break-words">
    <h1 className="font-display text-3xl font-black">Tailor Resume</h1>
    {busy && <p role="status">{busy}</p>}
    {error && <p role="alert" className="font-semibold">{error}</p>}
    {version ? <>
      <div className="flex flex-wrap gap-3 items-center">
        <button disabled={!!busy} onClick={() => {
          if (!dirty || window.confirm('Discard unsaved edits?')) { setVersion(null); setError('') }
        }}>← All drafts</button>
        <button className={action} disabled={!dirty || !!busy || !draft.trim()} onClick={() =>
          run('Saving…', saveEdits)
        }>{dirty ? 'Save edits' : 'Saved'}</button>
        <button className={action} disabled={!draft.trim() || !!busy} onClick={finalize}>Finalize &amp; Download PDF</button>
        <button disabled={!draft.trim() || !!busy} onClick={() => window.print()}>Print</button>
      </div>
      <p>Finalizing saves your edits and downloads only the resume text below. You can reopen and edit it later.</p>
      <fieldset disabled={!!busy} className="space-y-4 min-w-0">
        <Review {...{ version, draft, setDraft }} />
      </fieldset>
    </> : <>
      <button type="button" className={action} disabled={!!busy} onClick={() => setLatex(true)}>Keep my LaTeX template (.tex)</button>
      <p>Match your resume to a vacancy. Each run saves a separate draft and the job description.</p>
      <form onSubmit={generate}>
        <fieldset className={panel} disabled={!!busy}>
          <label className="block">Saved resume
            <select className={field} value={resumeId} required={!file} onChange={e => { setResumeId(e.target.value); setFile(null) }}>
              <option value="">Choose a resume or upload below</option>
              {sources.map(s => <option key={s._id} value={s._id}>{s.originalName}</option>)}
            </select>
          </label>
          <label className="block">Upload a text PDF
            <input key={file ? 'picked' : 'empty'} className={field} type="file" accept="application/pdf" onChange={e => {
              const selected = e.target.files[0]
              if (selected) { setFile(selected); setResumeId('') }
            }} />
          </label>
          {file && <p>Selected · {file.name}</p>}
          <div className="grid sm:grid-cols-2 gap-4">
            <label>Target role<input name="jobRole" required minLength={2} maxLength={120} className={field} /></label>
            <label>Company (optional)<input name="company" maxLength={120} className={field} /></label>
          </div>
          <label className="block">Job description
            <textarea name="jobDescription" required rows={8} minLength={40} maxLength={15000} className={field} placeholder="Paste responsibilities and qualifications…" />
          </label>
          <button className={action}>Generate tailored draft</button>
        </fieldset>
      </form>
      <section className={panel}>
        <h2 className="font-bold text-xl">Saved drafts</h2>
        {!versions.length && <p>No drafts yet.</p>}
        {versions.map(v => <div key={v._id} className="flex justify-between gap-3">
          <button className="text-left underline" disabled={!!busy} onClick={() => run('Opening…', async () => show((await tailorAPI.open(v._id)).data))}>
            {[v.jobRole, v.company, new Date(v.updatedAt).toLocaleString()].filter(Boolean).join(' · ')}
          </button>
          <button disabled={!!busy} onClick={() => {
            if (window.confirm('Delete this draft permanently?')) run('Deleting…', async () => {
              await tailorAPI.remove(v._id)
              setVersions(old => old.filter(x => x._id !== v._id))
            })
          }}>Delete</button>
        </div>)}
      </section>
    </>}
  </main>
}
